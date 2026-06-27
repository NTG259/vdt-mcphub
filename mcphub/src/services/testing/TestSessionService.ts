import { TestSessionDao, TestSessionDaoDbImpl, TestSessionDaoMemImpl } from '../../dao/TestSessionDao.js';
import { SandboxLeasePool } from '../sandbox/SandboxLeasePool.js';
import { ModelCaller, ModelMessage } from './ModelCaller.js';
import { ToolRunner } from './ToolRunner.js';
import { CreateTestSessionInput, ITestSession } from '../../types/index.js';

const SANDBOX_ENABLED = process.env.SANDBOX_ENABLED === 'true';
const MAX_TOOL_ROUNDS = 10;

// Built-in tools exposed to the model inside a testing session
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

const useDb = process.env.USE_DB === 'true';

export class TestSessionService {
  private dao: TestSessionDao;
  private pool: SandboxLeasePool;

  constructor() {
    this.dao = useDb ? new TestSessionDaoDbImpl() : new TestSessionDaoMemImpl();
    this.pool = SandboxLeasePool.getInstance();
  }

  async create(input: CreateTestSessionInput): Promise<ITestSession> {
    return this.dao.create({
      modelId: input.modelId,
      skillName: input.skillName,
      groupId: input.groupId,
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
    return this.dao.update(id, { status: 'cancelled', finishedAt: new Date().toISOString() });
  }

  // Runs the full test session lifecycle:
  //  1. Acquire sandbox lease (if sandbox is enabled)
  //  2. Loop: call model → if tool_call → run in sandbox → feed result back
  //  3. Release sandbox in finally block
  async run(sessionId: string): Promise<ITestSession> {
    let session = await this.dao.findById(sessionId);
    if (!session) throw new Error(`TestSession ${sessionId} not found`);

    await this.dao.update(sessionId, { status: 'running', startedAt: new Date().toISOString() });

    let leaseId: string | undefined;
    const logs: string[] = [];

    try {
      if (SANDBOX_ENABLED) {
        const lease = await this.pool.acquire({ testSessionId: sessionId });
        leaseId = lease.id;
        await this.dao.update(sessionId, {
          sandboxLeaseId: lease.id,
          sandboxProvider: 'lxd',
        });
        logs.push(`[sandbox] acquired container: ${lease.containerName}`);
      }

      const caller = new ModelCaller(session.modelId);
      const runner = leaseId ? new ToolRunner(leaseId, ['bash', 'write_file', 'read_file']) : null;

      const messages: ModelMessage[] = [
        {
          role: 'user',
          content: `You are running skill: ${session.skillName}. Group: ${session.groupId}. Complete the task.`,
        },
      ];

      let finalText = '';
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const response = await caller.call(messages, BUILTIN_TOOLS);

        if (response.type === 'text') {
          finalText = response.text ?? '';
          logs.push(`[model] final answer after ${round} tool round(s)`);
          break;
        }

        if (response.type === 'tool_call' && response.toolCall) {
          const { tool, input } = response.toolCall;
          logs.push(`[tool] calling: ${tool}`);

          let toolOutput = 'Sandbox is disabled — tool not executed.';
          let isError = false;

          if (runner) {
            const result = await runner.run(response.toolCall);
            toolOutput = result.output;
            isError = result.isError;
          }

          logs.push(`[tool] ${isError ? 'error' : 'ok'}: ${toolOutput.slice(0, 200)}`);

          messages.push({ role: 'assistant', content: JSON.stringify({ tool, input }) });
          messages.push({ role: 'tool', content: toolOutput, toolName: tool });
        }
      }

      const updated = await this.dao.update(sessionId, {
        status: 'passed',
        result: finalText,
        logs: logs.join('\n'),
        finishedAt: new Date().toISOString(),
      });

      return updated!;
    } catch (err) {
      logs.push(`[error] ${String(err)}`);
      const updated = await this.dao.update(sessionId, {
        status: 'error',
        logs: logs.join('\n'),
        finishedAt: new Date().toISOString(),
      });
      return updated!;
    } finally {
      if (leaseId) {
        try {
          await this.pool.release(leaseId);
          logs.push('[sandbox] released');
        } catch {
          // release errors are non-fatal
        }
      }
    }
  }
}
