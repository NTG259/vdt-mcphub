import { SandboxProvider } from './SandboxProvider.js';
import { LxdSandboxProvider } from './LxdSandboxProvider.js';
import { SandboxLeaseDao, SandboxLeaseDaoDbImpl, SandboxLeaseDaoMemImpl } from '../../dao/SandboxLeaseDao.js';
import {
  AcquireSandboxInput,
  ExecCommandInput,
  ExecCommandResult,
  ISandboxLease,
} from '../../types/index.js';

const CLEANUP_INTERVAL_MS = 60_000;
const useDb = process.env.USE_DB === 'true';

export class SandboxLeasePool {
  private static instance: SandboxLeasePool;
  private provider: SandboxProvider;
  private dao: SandboxLeaseDao;
  private cleanupTimer?: NodeJS.Timeout;

  private constructor() {
    this.dao = useDb ? new SandboxLeaseDaoDbImpl() : new SandboxLeaseDaoMemImpl();
    this.provider = new LxdSandboxProvider(this.dao);
  }

  static getInstance(): SandboxLeasePool {
    if (!SandboxLeasePool.instance) {
      SandboxLeasePool.instance = new SandboxLeasePool();
    }
    return SandboxLeasePool.instance;
  }

  startCleanupJob(): void {
    this.cleanupTimer = setInterval(() => this.cleanupExpiredLeases(), CLEANUP_INTERVAL_MS);
  }

  stopCleanupJob(): void {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }

  async acquire(input: AcquireSandboxInput): Promise<ISandboxLease> {
    return this.provider.acquire(input);
  }

  async exec(leaseId: string, command: ExecCommandInput): Promise<ExecCommandResult> {
    return this.provider.exec(leaseId, command);
  }

  async writeFile(leaseId: string, path: string, content: string): Promise<void> {
    return this.provider.writeFile(leaseId, path, content);
  }

  async readFile(leaseId: string, path: string): Promise<string> {
    return this.provider.readFile(leaseId, path);
  }

  async release(leaseId: string): Promise<void> {
    return this.provider.release(leaseId);
  }

  async provisionContainer(containerName: string): Promise<ISandboxLease> {
    return this.provider.provisionContainer(containerName);
  }

  async repair(leaseId: string): Promise<ISandboxLease | null> {
    const lease = await this.dao.findById(leaseId);
    if (!lease) return null;
    await this.provider.reset(leaseId);
    return this.dao.update(leaseId, {
      status: 'available',
      errorMessage: undefined,
      lastResetAt: new Date().toISOString(),
    });
  }

  async cleanupExpiredLeases(): Promise<void> {
    const expired = await this.dao.findExpired();
    for (const lease of expired) {
      try {
        await this.provider.release(lease.id);
      } catch {
        await this.dao.update(lease.id, { status: 'broken' });
      }
    }
  }

  async listLeases(): Promise<ISandboxLease[]> {
    return this.dao.findAll();
  }

  async markAvailable(leaseId: string): Promise<ISandboxLease | null> {
    const lease = await this.dao.findById(leaseId);
    if (!lease) return null;
    return this.dao.update(leaseId, {
      status: 'available',
      errorMessage: undefined,
      testSessionId: undefined,
      leasedAt: undefined,
      expiresAt: undefined,
      lastResetAt: new Date().toISOString(),
    });
  }

  async getPoolStatus(): Promise<{
    total: number;
    available: number;
    leased: number;
    resetting: number;
    broken: number;
  }> {
    const all = await this.dao.findAll();
    return {
      total: all.length,
      available: all.filter((l) => l.status === 'available').length,
      leased: all.filter((l) => l.status === 'leased').length,
      resetting: all.filter((l) => l.status === 'resetting').length,
      broken: all.filter((l) => l.status === 'broken').length,
    };
  }
}
