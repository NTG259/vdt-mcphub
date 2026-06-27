import { spawn } from 'node:child_process';
import { posix as pathPosix } from 'node:path';
import { SandboxProvider } from './SandboxProvider.js';
import { SandboxLeaseDao } from '../../dao/SandboxLeaseDao.js';
import {
  AcquireSandboxInput,
  ExecCommandInput,
  ExecCommandResult,
  ISandboxLease,
} from '../../types/index.js';

const LXD_PROJECT = process.env.LXD_PROJECT ?? 'mcphub-sandbox';
const LXD_BASE_INSTANCE = process.env.LXD_BASE_INSTANCE ?? 'mcphub-base';
const LXD_BASE_SNAPSHOT = process.env.LXD_BASE_SNAPSHOT ?? 'clean';
const DEFAULT_TIMEOUT_MS = Number(process.env.SANDBOX_DEFAULT_TIMEOUT_SEC ?? 120) * 1000;
const MAX_OUTPUT_BYTES = Number(process.env.SANDBOX_MAX_OUTPUT_BYTES ?? 1048576);
const WORKSPACE_ROOT = '/workspace';

// SSH config — set these env vars khi backend chạy trên Windows, LXD trên Linux riêng
const SSH_HOST = process.env.LXD_SSH_HOST ?? '';
const SSH_USER = process.env.LXD_SSH_USER ?? 'ubuntu';
const SSH_KEY_PATH = process.env.LXD_SSH_KEY_PATH ?? '';
const SSH_PORT = process.env.LXD_SSH_PORT ?? '22';

// Khi SSH_HOST có giá trị: gọi lệnh qua SSH
// Khi không có: gọi lxc trực tiếp (backend và LXD cùng máy Linux)
function buildCommand(lxcArgs: string[]): { cmd: string; args: string[] } {
  const lxcCmd = ['lxc', '--project', LXD_PROJECT, ...lxcArgs];

  if (SSH_HOST) {
    const sshArgs: string[] = [
      '-o', 'StrictHostKeyChecking=no',
      '-o', 'BatchMode=yes',
      '-p', SSH_PORT,
    ];
    if (SSH_KEY_PATH) sshArgs.push('-i', SSH_KEY_PATH);
    sshArgs.push(`${SSH_USER}@${SSH_HOST}`);
    sshArgs.push(...lxcCmd);
    return { cmd: 'ssh', args: sshArgs };
  }

  return { cmd: lxcCmd[0], args: lxcCmd.slice(1) };
}

function lxc(...args: string[]): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const { cmd, args: cmdArgs } = buildCommand(args);
    const proc = spawn(cmd, cmdArgs);
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
    proc.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    proc.on('error', (err) => resolve({ stdout, stderr: String(err), code: 1 }));
    proc.on('close', (code) => resolve({ stdout, stderr, code: code ?? 1 }));
  });
}

function isWorkspacePath(path: string): boolean {
  if (!path.startsWith('/')) return false;
  const normalized = pathPosix.normalize(path);
  return normalized.startsWith(`${WORKSPACE_ROOT}/`);
}

export class LxdSandboxProvider implements SandboxProvider {
  private dao: SandboxLeaseDao;

  constructor(dao: SandboxLeaseDao) {
    this.dao = dao;
  }

  async acquire(input: AcquireSandboxInput): Promise<ISandboxLease> {
    const timeoutSec = input.timeoutSec ?? DEFAULT_TIMEOUT_MS / 1000;
    const now = new Date();

    const lease = await this.dao.atomicAcquire({
      status: 'leased',
      testSessionId: input.testSessionId,
      leasedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + timeoutSec * 1000).toISOString(),
    });

    if (!lease) {
      throw new Error('No sandbox container available in pool');
    }

    return lease;
  }

  async exec(leaseId: string, input: ExecCommandInput): Promise<ExecCommandResult> {
    const lease = await this.dao.findById(leaseId);
    if (!lease || lease.status !== 'leased') {
      throw new Error(`Sandbox lease ${leaseId} is not active`);
    }

    const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const maxBytes = input.maxOutputBytes ?? MAX_OUTPUT_BYTES;

    return new Promise((resolve) => {
      const { cmd, args } = buildCommand([
        'exec', lease.containerName, '--', input.command, ...(input.args ?? []),
      ]);
      const proc = spawn(cmd, args);
      let stdout = '';
      let stderr = '';
      let timedOut = false;

      const timer = setTimeout(() => {
        timedOut = true;
        proc.kill('SIGKILL');
      }, timeoutMs);

      proc.stdout.on('data', (d: Buffer) => {
        if (stdout.length < maxBytes) stdout += d.toString();
      });
      proc.stderr.on('data', (d: Buffer) => {
        if (stderr.length < maxBytes) stderr += d.toString();
      });
      proc.on('error', (err) => {
        clearTimeout(timer);
        resolve({ stdout, stderr: String(err), exitCode: 1, timedOut });
      });
      proc.on('close', (code) => {
        clearTimeout(timer);
        resolve({ stdout, stderr, exitCode: code ?? 1, timedOut });
      });
    });
  }

  async writeFile(leaseId: string, path: string, content: string): Promise<void> {
    const lease = await this.dao.findById(leaseId);
    if (!lease || lease.status !== 'leased') {
      throw new Error(`Sandbox lease ${leaseId} is not active`);
    }
    if (!isWorkspacePath(path)) {
      throw new Error('Write is only allowed inside /workspace/');
    }

    // Với SSH: pipe content qua stdin của ssh → lxc file push
    await new Promise<void>((resolve, reject) => {
      const { cmd, args } = buildCommand(['file', 'push', '-', `${lease.containerName}${path}`]);
      const proc = spawn(cmd, args);
      let stderr = '';
      proc.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
      proc.stdin.write(content);
      proc.stdin.end();
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`writeFile failed: ${stderr || `exited with code ${code}`}`));
      });
    });
  }

  async readFile(leaseId: string, path: string): Promise<string> {
    const lease = await this.dao.findById(leaseId);
    if (!lease || lease.status !== 'leased') {
      throw new Error(`Sandbox lease ${leaseId} is not active`);
    }
    if (!isWorkspacePath(path)) {
      throw new Error('Read is only allowed inside /workspace/');
    }

    const result = await lxc('file', 'pull', `${lease.containerName}${path}`, '-');
    if (result.code !== 0) {
      throw new Error(`readFile failed: ${result.stderr}`);
    }
    return result.stdout;
  }

  async release(leaseId: string): Promise<void> {
    const lease = await this.dao.findById(leaseId);
    if (!lease) return;

    await this.dao.update(leaseId, {
      status: 'resetting',
      testSessionId: undefined,
      leasedAt: undefined,
      expiresAt: undefined,
    });

    try {
      await this.reset(leaseId);
    } catch (err) {
      await this.dao.update(leaseId, { status: 'broken', errorMessage: String(err) });
      return;
    }

    await this.dao.update(leaseId, {
      status: 'available',
      lastResetAt: new Date().toISOString(),
      errorMessage: undefined,
    });
  }

  async reset(leaseId: string): Promise<void> {
    const lease = await this.dao.findById(leaseId);
    if (!lease) throw new Error(`Sandbox lease ${leaseId} not found`);

    const stop = await lxc('stop', lease.containerName, '--force');
    if (stop.code !== 0) throw new Error(`Failed to stop container: ${stop.stderr}`);

    const restore = await lxc('restore', lease.containerName, LXD_BASE_SNAPSHOT);
    if (restore.code !== 0) throw new Error(`Failed to restore snapshot: ${restore.stderr}`);

    const start = await lxc('start', lease.containerName);
    if (start.code !== 0) throw new Error(`Failed to start container after restore: ${start.stderr}`);
  }

  async provisionContainer(containerName: string): Promise<ISandboxLease> {
    const copy = await lxc('copy', `${LXD_BASE_INSTANCE}/${LXD_BASE_SNAPSHOT}`, containerName);
    if (copy.code !== 0) throw new Error(`Failed to copy base container: ${copy.stderr}`);

    const start = await lxc('start', containerName);
    if (start.code !== 0) throw new Error(`Failed to start container: ${start.stderr}`);

    // Stop briefly to take a clean snapshot so reset() can restore it later
    const stop = await lxc('stop', containerName);
    if (stop.code !== 0) throw new Error(`Failed to stop container before snapshot: ${stop.stderr}`);

    const snap = await lxc('snapshot', containerName, LXD_BASE_SNAPSHOT);
    if (snap.code !== 0) throw new Error(`Failed to create snapshot on container: ${snap.stderr}`);

    const restart = await lxc('start', containerName);
    if (restart.code !== 0) throw new Error(`Failed to restart container after snapshot: ${restart.stderr}`);

    return this.dao.create({ provider: 'lxd', containerName, status: 'available' });
  }
}
