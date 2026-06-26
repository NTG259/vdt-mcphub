jest.mock('../../../src/services/sandbox/SandboxLeasePool.js', () => ({
  SandboxLeasePool: {
    getInstance: jest.fn(),
  },
}));

import { SandboxLeasePool } from '../../../src/services/sandbox/SandboxLeasePool.js';
import { ToolRunner } from '../../../src/services/testing/ToolRunner.js';

const getPool = SandboxLeasePool.getInstance as jest.Mock;

describe('ToolRunner sandbox acceptance', () => {
  const pool = {
    exec: jest.fn(),
    writeFile: jest.fn(),
    readFile: jest.fn(),
  };

  beforeEach(() => {
    getPool.mockReturnValue(pool);
  });

  it('rejects tools outside the group allow-list', async () => {
    const runner = new ToolRunner('lease-1', ['bash']);

    const result = await runner.run({ tool: 'read_file', input: { path: '/workspace/a.txt' } });

    expect(result).toEqual({
      output: 'Tool "read_file" is not allowed in this group.',
      isError: true,
    });
    expect(pool.readFile).not.toHaveBeenCalled();
  });

  it('executes allowed bash commands inside the sandbox lease', async () => {
    pool.exec.mockResolvedValue({
      stdout: 'ok',
      stderr: '',
      exitCode: 0,
      timedOut: false,
    });
    const runner = new ToolRunner('lease-1', ['bash']);

    const result = await runner.run({ tool: 'bash', input: { command: 'echo', args: ['ok'] } });

    expect(pool.exec).toHaveBeenCalledWith('lease-1', { command: 'echo', args: ['ok'] });
    expect(result).toEqual({
      output: 'ok',
      isError: false,
      execResult: { stdout: 'ok', stderr: '', exitCode: 0, timedOut: false },
    });
  });

  it('blocks file reads that escape /workspace after normalization', async () => {
    const runner = new ToolRunner('lease-1', ['read_file']);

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
    const runner = new ToolRunner('lease-1', ['write_file']);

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
