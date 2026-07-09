import { TestSessionDao } from '../../dao/TestSessionDao.js';
import { getBuiltinPromptDao, getBuiltinResourceDao, getTestSessionDao } from '../../dao/index.js';
import { SandboxLeasePool } from '../sandbox/SandboxLeasePool.js';
import { getSandboxSshTarget } from '../sandbox/sandboxSshTunnel.js';
import { getAgentProvider } from './agents/registry.js';
import { scoreAgainstExpectedOutput } from './selfScoring.js';
import {
  BuiltinPrompt,
  BuiltinResource,
  CreateTestSessionInput,
  ITestSession,
  ToolCallRecord,
} from '../../types/index.js';

const TEST_AGENT_GUARDRAIL = [
  'You are running a skill test. Follow the skill instructions exactly.',
  'Use only information from successful tool calls, provided resources, and user arguments.',
  'Do not invent, simulate, assume, or fabricate metrics, command outputs, server state, credentials, or health findings.',
  'If a required tool call fails or required evidence is missing, say that the task cannot be completed and report the tool error instead of producing the requested final report.',
  'Do not continue with hypothetical data after a tool error.',
].join('\n');

function renderTemplate(template: string, args: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => args[key] ?? `{{${key}}}`);
}

function hasToolErrors(toolCalls: ToolCallRecord[]): boolean {
  return toolCalls.some((call) => call.isError);
}

async function loadResources(skill: BuiltinPrompt): Promise<BuiltinResource[]> {
  if (!skill.resources?.length) return [];
  const resourceDao = getBuiltinResourceDao();
  const results: BuiltinResource[] = [];
  for (const uri of skill.resources) {
    const resource = await resourceDao.findByUri(uri);
    if (resource && resource.enabled !== false) {
      results.push(resource);
    }
  }
  return results;
}

export class TestSessionService {
  private dao: TestSessionDao;
  private pool: SandboxLeasePool;
  private cancelledIds = new Set<string>();
  private releasedLeaseIds = new Set<string>();
  private abortControllers = new Map<string, AbortController>();

  constructor() {
    this.dao = getTestSessionDao();
    this.pool = SandboxLeasePool.getInstance();
  }

  async create(input: CreateTestSessionInput, builtinPromptId: string): Promise<ITestSession> {
    return this.dao.create({
      modelId: input.modelId,
      skillName: input.skillName,
      builtinPromptId,
      groupId: input.groupId,
      arguments: input.arguments,
      sandboxEnabled: input.sandboxEnabled ?? false,
      status: 'queued',
    });
  }

  async getById(id: string): Promise<ITestSession | null> {
    return this.dao.findById(id);
  }

  async getAll(): Promise<ITestSession[]> {
    return this.dao.findAll();
  }

  async cancel(id: string): Promise<ITestSession | null> {
    const session = await this.dao.findById(id);
    if (!session) return null;
    this.cancelledIds.add(id);
    // Abort Goose subprocess if running
    this.abortControllers.get(id)?.abort();
    // Release sandbox immediately if already acquired, don't wait for run() to detect cancellation
    if (session.sandboxLeaseId) {
      this.releasedLeaseIds.add(session.sandboxLeaseId);
      this.pool.release(session.sandboxLeaseId).catch(() => {});
    }
    return this.dao.update(id, { status: 'cancelled', finishedAt: new Date().toISOString() });
  }

  async run(sessionId: string): Promise<ITestSession> {
    const session = await this.dao.findById(sessionId);
    if (!session) throw new Error(`TestSession ${sessionId} not found`);

    if (session.status !== 'queued') {
      return session;
    }

    // Resolve skill template — prefer the FK (immune to renames); fall back to the
    // name snapshot for sessions created before builtinPromptId existed.
    const promptDao = getBuiltinPromptDao();
    const skill = session.builtinPromptId
      ? await promptDao.findById(session.builtinPromptId)
      : await promptDao.findByName(session.skillName);
    if (!skill || skill.type !== 'skill' || skill.enabled === false) {
      return (await this.dao.update(sessionId, {
        status: 'error',
        errorMessage: `Skill '${session.skillName}' not found or disabled`,
        finishedAt: new Date().toISOString(),
      }))!;
    }

    const renderedPrompt = renderTemplate(skill.template, session.arguments ?? {});
    const resources = await loadResources(skill);

    await this.dao.update(sessionId, { status: 'running', startedAt: new Date().toISOString() });

    const logs: string[] = [];
    const toolCallLog: ToolCallRecord[] = [];

    const appendLog = (line: string) => {
      logs.push(line);
      this.dao.update(sessionId, { logs: logs.join('\n') }).catch(() => {});
    };

    // Persisted as each tool call completes (not just at the end of the run) so
    // the history already made is kept even if the session is cancelled or the
    // agent process errors out mid-run.
    const appendToolCall = (call: ToolCallRecord) => {
      toolCallLog.push(call);
      this.dao.update(sessionId, { toolCalls: toolCallLog }).catch(() => {});
    };

    const abort = new AbortController();
    this.abortControllers.set(sessionId, abort);

    // Prepend test guardrails and resource content into the prompt.
    let fullPrompt = `${TEST_AGENT_GUARDRAIL}\n\nSkill instructions:\n${renderedPrompt}`;
    for (const resource of resources) {
      appendLog(`[resource] loaded: ${resource.uri}`);
      fullPrompt += `\n\nResource ${resource.uri}:\n${resource.content}`;
    }

    const provider = getAgentProvider(session.modelId);
    if (!provider) {
      return (await this.dao.update(sessionId, {
        status: 'error',
        errorMessage: `Unknown agent '${session.modelId}'`,
        finishedAt: new Date().toISOString(),
      }))!;
    }

    // Sandbox is acquired up front so a pool-exhaustion failure ends the
    // session with a clear error instead of silently running unsandboxed.
    let leaseId: string | undefined;
    if (session.sandboxEnabled) {
      try {
        const lease = await this.pool.acquire({ testSessionId: sessionId });
        leaseId = lease.id;
        await this.dao.update(sessionId, { sandboxLeaseId: lease.id, sandboxProvider: 'lxd' });
        appendLog(`[sandbox] acquired container: ${lease.containerName}`);

        const sshTarget = getSandboxSshTarget(lease.containerName);
        if (sshTarget) {
          fullPrompt += `\n\nSandbox SSH access (dùng để SSH vào máy sandbox nếu skill yêu cầu kết nối SSH tới server):\nhost=${sshTarget.host}\nport=${sshTarget.port}\nusername=${sshTarget.username}\npassword=${sshTarget.password}`;
          appendLog(`[sandbox] SSH target: ${sshTarget.host}:${sshTarget.port}`);
        }
      } catch (err) {
        appendLog(`[error] ${String(err)}`);
        return (await this.dao.update(sessionId, {
          status: 'error',
          errorMessage: `Failed to acquire sandbox: ${String(err)}`,
          finishedAt: new Date().toISOString(),
        }))!;
      }
    }

    try {
      appendLog(`[agent:${provider.id}] starting for group '${session.groupId}'`);
      const { text: finalText, toolCalls } = await provider.run({
        prompt: fullPrompt,
        groupId: session.groupId,
        onLog: appendLog,
        onToolCall: appendToolCall,
        signal: abort.signal,
        sandboxLeaseId: leaseId,
      });
      const toolErrors = hasToolErrors(toolCalls);
      const finalStatus = finalText && !toolErrors ? 'passed' : 'failed';
      if (finalText) {
        appendLog(`[agent:${provider.id}] done — ${finalText.length} chars`);
      } else {
        appendLog(`[failed] ${provider.id} did not produce a response`);
      }
      if (toolErrors) {
        appendLog('[failed] one or more tool calls returned errors');
      }

      const finished = (await this.dao.update(sessionId, {
        status: finalStatus,
        result: finalText,
        toolCalls,
        logs: logs.join('\n'),
        finishedAt: new Date().toISOString(),
      }))!;

      if (skill.expectedOutput?.length) {
        try {
          appendLog(`[selfscore] grading run against ${skill.expectedOutput.length} criteria...`);
          const results = await scoreAgainstExpectedOutput({
            skillInstructions: renderedPrompt,
            expectedOutput: skill.expectedOutput,
            finalText,
            toolCalls,
            signal: abort.signal,
          });
          const failedRequired = results.filter((r) => r.required && !r.passed).length;
          appendLog(
            `[selfscore] ${results.filter((r) => r.passed).length}/${results.length} criteria passed` +
              (failedRequired ? ` (${failedRequired} required criteria failed)` : ''),
          );
          return (await this.dao.update(sessionId, {
            selfScoreResults: results,
            selfScoredAt: new Date().toISOString(),
            logs: logs.join('\n'),
          }))!;
        } catch (scoreErr) {
          appendLog(`[selfscore:error] ${String(scoreErr)}`);
          return (await this.dao.update(sessionId, { logs: logs.join('\n') }))!;
        }
      }

      return finished;
    } catch (err) {
      const isCancelled = this.cancelledIds.has(sessionId);
      if (isCancelled) {
        this.cancelledIds.delete(sessionId);
        return (await this.dao.update(sessionId, { logs: logs.join('\n') }))!;
      }
      appendLog(`[error] ${String(err)}`);
      return (await this.dao.update(sessionId, {
        status: 'error',
        errorMessage: String(err),
        logs: logs.join('\n'),
        finishedAt: new Date().toISOString(),
      }))!;
    } finally {
      this.abortControllers.delete(sessionId);
      if (leaseId && !this.releasedLeaseIds.delete(leaseId)) {
        try {
          await this.pool.release(leaseId);
          appendLog('[sandbox] released');
        } catch {
          // release errors are non-fatal
        }
      }
    }
  }
}
