jest.mock('../../../src/services/sandbox/SandboxLeasePool.js', () => ({
  SandboxLeasePool: {
    getInstance: jest.fn(),
  },
}));

jest.mock('../../../src/services/mcpService.js', () => ({
  callMcpToolInGroup: jest.fn(),
}));

import { SandboxLeasePool } from '../../../src/services/sandbox/SandboxLeasePool.js';
import { callMcpToolInGroup } from '../../../src/services/mcpService.js';
import { ToolRunner } from '../../../src/services/testing/ToolRunner.js';

const getPool = SandboxLeasePool.getInstance as jest.Mock;
const mockCallMcpToolInGroup = callMcpToolInGroup as jest.Mock;

// ToolRunner('groupId', 'leaseId'?) — sandbox built-ins (bash/read_file/write_file) run
// in the leased container; any other tool name is forwarded to the group's MCP servers
// via callMcpToolInGroup, which itself enforces which tools the group exposes.
describe('ToolRunner sandbox acceptance', () => {
  const pool = {
    exec: jest.fn(),
    writeFile: jest.fn(),
    readFile: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    getPool.mockReturnValue(pool);
  });

  it('forwards non-sandbox tools to the group via callMcpToolInGroup', async () => {
    mockCallMcpToolInGroup.mockResolvedValue({ output: 'search results', isError: false });
    const runner = new ToolRunner('group-1', 'lease-1');

    const result = await runner.run({ tool: 'search_docs', input: { query: 'foo' } });

    expect(mockCallMcpToolInGroup).toHaveBeenCalledWith('search_docs', { query: 'foo' }, 'group-1');
    expect(result).toEqual({ output: 'search results', isError: false });
  });

  it('reports an error when the forwarded MCP tool call throws', async () => {
    mockCallMcpToolInGroup.mockRejectedValue(new Error("Tool 'search_docs' not found in group 'group-1'"));
    const runner = new ToolRunner('group-1', 'lease-1');

    const result = await runner.run({ tool: 'search_docs', input: {} });

    expect(result).toEqual({
      output: "Error: Tool 'search_docs' not found in group 'group-1'",
      isError: true,
    });
  });

  it('executes allowed bash commands inside the sandbox lease', async () => {
    pool.exec.mockResolvedValue({
      stdout: 'ok',
      stderr: '',
      exitCode: 0,
      timedOut: false,
    });
    const runner = new ToolRunner('group-1', 'lease-1');

    const result = await runner.run({ tool: 'bash', input: { command: 'echo', args: ['ok'] } });

    expect(pool.exec).toHaveBeenCalledWith('lease-1', { command: 'echo', args: ['ok'] });
    expect(result).toEqual({
      output: 'ok',
      isError: false,
      execResult: { stdout: 'ok', stderr: '', exitCode: 0, timedOut: false },
    });
  });

  it('reports sandbox tools as disabled when no lease is held', async () => {
    const runner = new ToolRunner('group-1');

    const result = await runner.run({ tool: 'bash', input: { command: 'echo', args: ['ok'] } });

    expect(result).toEqual({ output: 'Sandbox is disabled — tool not executed.', isError: true });
    expect(pool.exec).not.toHaveBeenCalled();
  });

  it('blocks file reads that escape /workspace after normalization', async () => {
    const runner = new ToolRunner('group-1', 'lease-1');

    const result = await runner.run({
      tool: 'read_file',
      input: { path: '/workspace/../etc/passwd' },
    });

    expect(result).toEqual({
      output: 'Read is only allowed inside /workspace/',
      isError: true,
    });
    expect(pool.readFile).not.toHaveBeenCalled();
  });

  it('blocks file writes that escape /workspace after normalization', async () => {
    const runner = new ToolRunner('group-1', 'lease-1');

    const result = await runner.run({
      tool: 'write_file',
      input: { path: '/workspace/../tmp/secret', content: 'x' },
    });

    expect(result).toEqual({
      output: 'Write is only allowed inside /workspace/',
      isError: true,
    });
    expect(pool.writeFile).not.toHaveBeenCalled();
  });
});
