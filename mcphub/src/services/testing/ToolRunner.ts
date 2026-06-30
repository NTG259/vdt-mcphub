import { SandboxLeasePool } from '../sandbox/SandboxLeasePool.js';
import { callMcpToolInGroup } from '../mcpService.js';
import { ToolCallRequest } from './ModelCaller.js';
import { ExecCommandResult } from '../../types/index.js';
import { posix as pathPosix } from 'node:path';

export interface ToolRunResult {
  output: string;
  isError: boolean;
  execResult?: ExecCommandResult;
}

const SANDBOX_TOOLS = new Set(['bash', 'write_file', 'read_file']);

function isWorkspacePath(path: string): boolean {
  if (!path.startsWith('/')) return false;
  const normalized = pathPosix.normalize(path);
  return normalized.startsWith('/workspace/');
}

// Dispatches tool calls: sandbox built-ins go to the LXD container,
// everything else is forwarded to the MCP server that owns the tool within the group.
export class ToolRunner {
  private leaseId: string | undefined;
  private groupId: string;
  private pool: SandboxLeasePool;

  constructor(groupId: string, leaseId?: string) {
    this.leaseId = leaseId;
    this.groupId = groupId;
    this.pool = SandboxLeasePool.getInstance();
  }

  async run(request: ToolCallRequest): Promise<ToolRunResult> {
    if (SANDBOX_TOOLS.has(request.tool)) {
      return this.runSandboxTool(request);
    }
    return this.runMcpTool(request);
  }

  private async runSandboxTool(request: ToolCallRequest): Promise<ToolRunResult> {
    if (!this.leaseId) {
      return { output: 'Sandbox is disabled — tool not executed.', isError: true };
    }
    if (request.tool === 'bash') {
      return this.runBash(request.input as { command: string; args?: string[] });
    }
    if (request.tool === 'write_file') {
      return this.runWriteFile(request.input as { path: string; content: string });
    }
    if (request.tool === 'read_file') {
      return this.runReadFile(request.input as { path: string });
    }
    return { output: `Unknown sandbox tool: ${request.tool}`, isError: true };
  }

  private async runMcpTool(request: ToolCallRequest): Promise<ToolRunResult> {
    try {
      return await callMcpToolInGroup(request.tool, request.input, this.groupId);
    } catch (err) {
      return { output: String(err), isError: true };
    }
  }

  private async runBash(input: { command: string; args?: string[] }): Promise<ToolRunResult> {
    const result = await this.pool.exec(this.leaseId!, {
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
      await this.pool.writeFile(this.leaseId!, input.path, input.content);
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
      const content = await this.pool.readFile(this.leaseId!, input.path);
      return { output: content, isError: false };
    } catch (err) {
      return { output: String(err), isError: true };
    }
  }
}
