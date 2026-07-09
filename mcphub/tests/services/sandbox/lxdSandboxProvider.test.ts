import { EventEmitter } from 'node:events';
import { ISandboxLease } from '../../../src/types/index.js';

const mockSpawn = jest.fn();
const mockDao = {
  atomicAcquire: jest.fn(),
  findById: jest.fn(),
  findAll: jest.fn(),
  update: jest.fn(),
  create: jest.fn(),
};

jest.mock('node:child_process', () => ({
  spawn: mockSpawn,
}));

import { LxdSandboxProvider } from '../../../src/services/sandbox/LxdSandboxProvider.js';

function lease(overrides: Partial<ISandboxLease> = {}): ISandboxLease {
  return {
    id: 'lease-1',
    provider: 'lxd',
    containerName: 'sandbox-1',
    status: 'leased',
    createdAt: '2026-06-26T00:00:00.000Z',
    updatedAt: '2026-06-26T00:00:00.000Z',
    ...overrides,
  };
}

function fakeProcess(options: { stdout?: string; stderr?: string; code?: number } = {}) {
  const proc = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stderr: EventEmitter;
    stdin: { write: jest.Mock; end: jest.Mock };
    kill: jest.Mock;
  };

  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.stdin = { write: jest.fn(), end: jest.fn() };
  proc.kill = jest.fn();

  setImmediate(() => {
    if (options.stdout) proc.stdout.emit('data', Buffer.from(options.stdout));
    if (options.stderr) proc.stderr.emit('data', Buffer.from(options.stderr));
    proc.emit('close', options.code ?? 0);
  });

  return proc;
}

describe('LxdSandboxProvider sandbox acceptance', () => {
  beforeEach(() => {
    mockSpawn.mockImplementation(() => fakeProcess());
  });

  it('acquires the oldest available sandbox lease for a test session', async () => {
    const leased = lease({ status: 'leased', testSessionId: 'session-1' });
    mockDao.atomicAcquire.mockResolvedValue(leased);

    const provider = new LxdSandboxProvider(mockDao as any);
    const result = await provider.acquire({ testSessionId: 'session-1', timeoutSec: 30 });

    expect(mockDao.atomicAcquire).toHaveBeenCalledWith({
      status: 'leased',
      testSessionId: 'session-1',
      leasedAt: expect.any(String),
      expiresAt: expect.any(String),
    });
    expect(result).toBe(leased);
  });

  it('executes commands through lxc in the configured project', async () => {
    mockDao.findById.mockResolvedValue(lease());
    mockSpawn.mockImplementation(() => fakeProcess({ stdout: 'hello\n', code: 0 }));

    const provider = new LxdSandboxProvider(mockDao as any);
    const result = await provider.exec('lease-1', { command: 'echo', args: ['hello'] });

    expect(mockSpawn).toHaveBeenCalledWith('lxc', [
      '--project',
      'mcphub-sandbox',
      'exec',
      'sandbox-1',
      '--',
      'echo',
      'hello',
    ]);
    expect(result).toEqual({ stdout: 'hello\n', stderr: '', exitCode: 0, timedOut: false });
  });

  it('writes file content through stdin without a duplicate lxc call', async () => {
    mockDao.findById.mockResolvedValue(lease());
    const proc = fakeProcess();
    mockSpawn.mockReturnValue(proc);

    const provider = new LxdSandboxProvider(mockDao as any);
    await provider.writeFile('lease-1', '/workspace/output.txt', 'content');

    expect(mockSpawn).toHaveBeenCalledTimes(1);
    expect(mockSpawn).toHaveBeenCalledWith('lxc', [
      '--project',
      'mcphub-sandbox',
      'file',
      'push',
      '-',
      'sandbox-1/workspace/output.txt',
    ]);
    expect(proc.stdin.write).toHaveBeenCalledWith('content');
    expect(proc.stdin.end).toHaveBeenCalled();
  });

  it('rejects read and write paths that escape /workspace', async () => {
    mockDao.findById.mockResolvedValue(lease());
    const provider = new LxdSandboxProvider(mockDao as any);

    await expect(provider.readFile('lease-1', '/workspace/../etc/passwd')).rejects.toThrow(
      'Read is only allowed inside /workspace/',
    );
    await expect(
      provider.writeFile('lease-1', '/workspace/../tmp/secret', 'x'),
    ).rejects.toThrow('Write is only allowed inside /workspace/');
    expect(mockSpawn).not.toHaveBeenCalled();
  });

  it('resets and returns a lease to the available pool on release', async () => {
    mockDao.findById.mockResolvedValue(lease());
    mockDao.update.mockResolvedValue(lease({ status: 'available' }));

    const provider = new LxdSandboxProvider(mockDao as any);
    await provider.release('lease-1');

    expect(mockDao.update).toHaveBeenNthCalledWith(1, 'lease-1', {
      status: 'resetting',
      testSessionId: undefined,
      leasedAt: undefined,
      expiresAt: undefined,
    });
    expect(mockSpawn).toHaveBeenNthCalledWith(1, 'lxc', [
      '--project',
      'mcphub-sandbox',
      'stop',
      'sandbox-1',
      '--force',
    ]);
    expect(mockSpawn).toHaveBeenNthCalledWith(2, 'lxc', [
      '--project',
      'mcphub-sandbox',
      'restore',
      'sandbox-1',
      'clean',
    ]);
    expect(mockSpawn).toHaveBeenNthCalledWith(3, 'lxc', [
      '--project',
      'mcphub-sandbox',
      'start',
      'sandbox-1',
    ]);
    expect(mockDao.update).toHaveBeenNthCalledWith(2, 'lease-1', {
      status: 'available',
      lastResetAt: expect.any(String),
      errorMessage: undefined,
    });
  });

  it('assigns the next free ssh tunnel port when provisioning a new container', async () => {
    mockDao.findAll.mockResolvedValue([
      lease({ containerName: 'mcphub-sbx-001', sshTunnelPort: 2201 }),
      lease({ containerName: 'mcphub-sbx-002', sshTunnelPort: 2202 }),
    ]);
    mockDao.create.mockResolvedValue(lease({ containerName: 'mcphub-sbx-003', sshTunnelPort: 2203 }));

    const provider = new LxdSandboxProvider(mockDao as any);
    await provider.provisionContainer('mcphub-sbx-003');

    expect(mockDao.create).toHaveBeenCalledWith({
      provider: 'lxd',
      containerName: 'mcphub-sbx-003',
      status: 'available',
      sshTunnelPort: 2203,
    });
  });

  it('assigns the first free port lower in the range if one was freed up', async () => {
    mockDao.findAll.mockResolvedValue([
      lease({ containerName: 'mcphub-sbx-001', sshTunnelPort: 2201 }),
      lease({ containerName: 'mcphub-sbx-003', sshTunnelPort: 2203 }),
    ]);
    mockDao.create.mockResolvedValue(lease({ containerName: 'mcphub-sbx-002', sshTunnelPort: 2202 }));

    const provider = new LxdSandboxProvider(mockDao as any);
    await provider.provisionContainer('mcphub-sbx-002');

    expect(mockDao.create).toHaveBeenCalledWith({
      provider: 'lxd',
      containerName: 'mcphub-sbx-002',
      status: 'available',
      sshTunnelPort: 2202,
    });
  });
});
