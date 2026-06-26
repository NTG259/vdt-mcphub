import { SandboxLeasePool } from '../sandbox/SandboxLeasePool.js';
import { ToolCallRequest } from './ModelCaller.js';
import { ExecCommandResult } from '../../types/index.js';
import { posix as pathPosix } from 'node:path';

export interface ToolRunResult {
  output: string;
  isError: boolean;
  execResult?: ExecCommandResult;
}

function isWorkspacePath(path: string): boolean {
  if (!path.startsWith('/')) return false;
  const normalized = pathPosix.normalize(path);
  return normalized.startsWith('/workspace/');
}

// Validates that the requested tool belongs to the group's allowed tools,
// then executes it inside the sandbox container.
export class ToolRunner {
  private leaseId: string;
  private allowedTools: Set<string>;
  private pool: SandboxLeasePool;

  constructor(leaseId: string, allowedTools: string[]) {
    this.leaseId = leaseId;
    this.allowedTools = new Set(allowedTools);
    this.pool = SandboxLeasePool.getInstance();
  }

  async run(request: ToolCallRequest): Promise<ToolRunResult> {
    if (!this.allowedTools.has(request.tool)) {
      return {
        output: `Tool "${request.tool}" is not allowed in this group.`,
        isError: true,
      };
    }

    // Built-in tool: bash — execute a shell command inside the sandbox
    if (request.tool === 'bash') {
      return this.runBash(request.input as { command: string; args?: string[] });
    }

    // Built-in tool: write_file — write content to a path in the sandbox
    if (request.tool === 'write_file') {
      return this.runWriteFile(request.input as { path: string; content: string });
    }

    // Built-in tool: read_file — read a file from the sandbox
    if (request.tool === 'read_file') {
      return this.runReadFile(request.input as { path: string });
    }

    return { output: `Unknown tool: ${request.tool}`, isError: true };
  }

  private async runBash(input: { command: string; args?: string[] }): Promise<ToolRunResult> {
    const result = await this.pool.exec(this.leaseId, {
      command: input.command,
      args: input.args,
    });
    const output = [result.stdout, result.stderr].filter(Boolean).join('\n');
    return {
      output: result.timedOut ? `[timed out]\n${output}` : output,
      isError: result.exitCode !== 0 || result.timedOut,
      execResult: result,
    };
  }

  private async runWriteFile(input: { path: string; content: string }): Promise<ToolRunResult> {
    if (!isWorkspacePath(input.path)) {
      return { output: 'Write is only allowed inside /workspace/', isError: true };
    }
    try {
      await this.pool.writeFile(this.leaseId, input.path, input.content);
      return { output: `Written to ${input.path}`, isError: false };
    } catch (err) {
      return { output: String(err), isError: true };
    }
  }

  private async runReadFile(input: { path: string }): Promise<ToolRunResult> {
    if (!isWorkspacePath(input.path)) {
      return { output: 'Read is only allowed inside /workspace/', isError: true };
    }
    try {
      const content = await this.pool.readFile(this.leaseId, input.path);
      return { output: content, isError: false };
    } catch (err) {
      return { output: String(err), isError: true };
    }
  }
}
