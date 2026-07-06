import { Tool as McpTool } from '@modelcontextprotocol/sdk/types.js';
import { SandboxLeasePool } from './SandboxLeasePool.js';

// Tools that get routed into the leased LXD container instead of a real MCP
// server. Only ever exposed/dispatched when the connecting agent carries a
// valid sandbox lease id (see requestContextService.getSandboxLeaseContext()).
export const SANDBOX_TOOL_NAMES = new Set(['bash', 'write_file', 'read_file']);

export const SANDBOX_TOOL_SCHEMAS: McpTool[] = [
  {
    name: 'bash',
    description: 'Run a shell command inside the isolated test sandbox',
    inputSchema: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'The executable to run' },
        args: { type: 'array', items: { type: 'string' }, description: 'Command arguments' },
      },
      required: ['command'],
    },
  },
  {
    name: 'write_file',
    description: 'Write content to a file inside /workspace/ in the test sandbox',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        content: { type: 'string' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'read_file',
    description: 'Read a file from /workspace/ in the test sandbox',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
      },
      required: ['path'],
    },
  },
];

export interface SandboxToolResult {
  content: { type: 'text'; text: string }[];
  isError: boolean;
}

// lease status ('leased') and /workspace/ path restrictions are enforced by
// SandboxLeasePool/LxdSandboxProvider itself — errors surface as isError here.
export async function runSandboxTool(
  leaseId: string,
  toolName: string,
  args: Record<string, unknown>,
): Promise<SandboxToolResult> {
  const pool = SandboxLeasePool.getInstance();

  try {
    if (toolName === 'bash') {
      const { command, args: cmdArgs } = args as { command: string; args?: string[] };
      const result = await pool.exec(leaseId, { command, args: cmdArgs });
      const output = [result.stdout, result.stderr].filter(Boolean).join('\n');
      return {
        content: [{ type: 'text', text: result.timedOut ? `[timed out]\n${output}` : output }],
        isError: result.exitCode !== 0 || result.timedOut,
      };
    }

    if (toolName === 'write_file') {
      const { path, content } = args as { path: string; content: string };
      await pool.writeFile(leaseId, path, content);
      return { content: [{ type: 'text', text: `Written to ${path}` }], isError: false };
    }

    if (toolName === 'read_file') {
      const { path } = args as { path: string };
      const content = await pool.readFile(leaseId, path);
      return { content: [{ type: 'text', text: content }], isError: false };
    }

    return { content: [{ type: 'text', text: `Unknown sandbox tool: ${toolName}` }], isError: true };
  } catch (err) {
    return { content: [{ type: 'text', text: String(err) }], isError: true };
  }
}
