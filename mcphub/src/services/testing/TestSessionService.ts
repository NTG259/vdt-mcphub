import { TestSessionDao } from '../../dao/TestSessionDao.js';
import { getBuiltinPromptDao, getBuiltinResourceDao, getTestSessionDao } from '../../dao/index.js';
import { SandboxLeasePool } from '../sandbox/SandboxLeasePool.js';
import { ModelCaller, ModelMessage } from './ModelCaller.js';
import { ToolRunner } from './ToolRunner.js';
import { runGooseAgent } from './GooseCaller.js';
import { getGroupMcpTools } from '../mcpService.js';
import {
  BuiltinPrompt,
  BuiltinResource,
  CreateTestSessionInput,
  ITestSession,
  ToolCallRecord,
} from '../../types/index.js';

const SANDBOX_ENABLED = process.env.SANDBOX_ENABLED === 'true';
const MAX_TOOL_ROUNDS = 10;
const TEST_AGENT_GUARDRAIL = [
  'You are running a skill test. Follow the skill instructions exactly.',
  'Use only information from successful tool calls, provided resources, and user arguments.',
  'Do not invent, simulate, assume, or fabricate metrics, command outputs, server state, credentials, or health findings.',
  'If a required tool call fails or required evidence is missing, say that the task cannot be completed and report the tool error instead of producing the requested final report.',
  'Do not continue with hypothetical data after a tool error.',
].join('\n');

const BUILTIN_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'bash',
      description: 'Run a shell command inside the isolated sandbox',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'The executable to run' },
          args: { type: 'array', items: { type: 'string' }, description: 'Command arguments' },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Write content to a file inside /workspace/ in the sandbox',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          content: { type: 'string' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Read a file from /workspace/ in the sandbox',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string' },
        },
        required: ['path'],
      },
    },
  },
];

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

    const appendLog = (line: string) => {
      logs.push(line);
      this.dao.update(sessionId, { logs: logs.join('\n') }).catch(() => {});
    };

    // ── Goose agent path ─────────────────────────────────────────
    if (session.modelId === 'goose') {
      const abort = new AbortController();
      this.abortControllers.set(sessionId, abort);

      // Prepend test guardrails and resource content into the prompt.
      let fullPrompt = `${TEST_AGENT_GUARDRAIL}\n\nSkill instructions:\n${renderedPrompt}`;
      for (const resource of resources) {
        appendLog(`[resource] loaded: ${resource.uri}`);
        fullPrompt += `\n\nResource ${resource.uri}:\n${resource.content}`;
      }

      try {
        appendLog(`[goose] starting agent for group '${session.groupId}'`);
        const { text: finalText, toolCalls } = await runGooseAgent(fullPrompt, session.groupId, appendLog, abort.signal);
        const toolErrors = hasToolErrors(toolCalls);
        const finalStatus = finalText && !toolErrors ? 'passed' : 'failed';
        if (finalText) {
          appendLog(`[goose] done — ${finalText.length} chars`);
        } else {
          appendLog('[failed] Goose did not produce a response');
        }
        if (toolErrors) {
          appendLog('[failed] one or more tool calls returned errors');
        }

        return (await this.dao.update(sessionId, {
          status: finalStatus,
          result: finalText,
          toolCalls,
          logs: logs.join('\n'),
          finishedAt: new Date().toISOString(),
        }))!;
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
      }
    }

    // ── Ollama/ModelCaller path ──────────────────────────────────
    let leaseId: string | undefined;

    try {
      if (SANDBOX_ENABLED) {
        const lease = await this.pool.acquire({ testSessionId: sessionId });
        leaseId = lease.id;
        await this.dao.update(sessionId, { sandboxLeaseId: lease.id, sandboxProvider: 'lxd' });
        appendLog(`[sandbox] acquired container: ${lease.containerName}`);
      }

      const caller = new ModelCaller(session.modelId);
      const runner = new ToolRunner(session.groupId, leaseId);

      // Fetch MCP tools exposed by the group and merge with sandbox built-ins
      const mcpTools = await getGroupMcpTools(session.groupId);
      appendLog(`[group] ${mcpTools.length} MCP tool(s) available from group '${session.groupId}'`);
      const sandboxTools = SANDBOX_ENABLED ? BUILTIN_TOOLS : [];
      const allTools = [
        ...sandboxTools,
        ...mcpTools.map((t) => ({
          type: 'function',
          function: {
            name: t.name,
            description: t.description,
            parameters: t.inputSchema,
          },
        })),
      ];

      // Build initial messages: guardrails + rendered skill prompt + resource contents.
      const messages: ModelMessage[] = [
        { role: 'system', content: TEST_AGENT_GUARDRAIL },
        { role: 'user', content: `Skill instructions:\n${renderedPrompt}` },
      ];
      for (const resource of resources) {
        appendLog(`[resource] loaded: ${resource.uri}`);
        messages.push({
          role: 'user',
          content: `Resource ${resource.uri}:\n${resource.content}`,
        });
      }

      const toolCallRecords: ToolCallRecord[] = [];
      let finalText = '';
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        // Check cancellation before each round
        if (this.cancelledIds.has(sessionId)) {
          appendLog('[cancelled] session cancelled by user');
          this.cancelledIds.delete(sessionId);
          return (await this.dao.update(sessionId, {
            toolCalls: toolCallRecords,
            logs: logs.join('\n'),
          }))!;
        }

        const response = await caller.call(messages, allTools);

        if (response.type === 'text') {
          finalText = response.text ?? '';
          appendLog(`[model] final answer after ${round} tool round(s)`);
          break;
        }

        if (response.type === 'tool_call' && response.toolCall) {
          const { tool, input } = response.toolCall;
          const callStartedAt = new Date().toISOString();
          appendLog(`[tool] calling: ${tool}`);

          const result = await runner.run(response.toolCall);
          const toolOutput = result.output;
          const isError = result.isError;

          appendLog(`[tool] ${isError ? 'error' : 'ok'}: ${toolOutput.slice(0, 200)}`);
          toolCallRecords.push({
            tool,
            input,
            output: toolOutput,
            isError,
            startedAt: callStartedAt,
            finishedAt: new Date().toISOString(),
          });
          messages.push({ role: 'assistant', content: JSON.stringify({ tool, input }) });
          messages.push({ role: 'tool', content: toolOutput, toolName: tool });
        }
      }

      // Set 'failed' if the model never produced a final text response or any tool failed.
      const toolErrors = hasToolErrors(toolCallRecords);
      const finalStatus = finalText && !toolErrors ? 'passed' : 'failed';
      if (!finalText) {
        appendLog(`[failed] model did not produce a final answer within ${MAX_TOOL_ROUNDS} rounds`);
      }
      if (toolErrors) {
        appendLog('[failed] one or more tool calls returned errors');
      }

      return (await this.dao.update(sessionId, {
        status: finalStatus,
        result: finalText,
        toolCalls: toolCallRecords,
        logs: logs.join('\n'),
        finishedAt: new Date().toISOString(),
      }))!;
    } catch (err) {
      appendLog(`[error] ${String(err)}`);
      return (await this.dao.update(sessionId, {
        status: 'error',
        errorMessage: String(err),
        logs: logs.join('\n'),
        finishedAt: new Date().toISOString(),
      }))!;
    } finally {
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
