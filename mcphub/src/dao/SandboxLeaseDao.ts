import { randomUUID } from 'node:crypto';
import { ISandboxLease, SandboxLeaseStatus } from '../types/index.js';
import { SandboxLeaseRepository } from '../db/repositories/SandboxLeaseRepository.js';
import { SandboxLease } from '../db/entities/SandboxLease.js';

export interface SandboxLeaseDao {
  findAll(): Promise<ISandboxLease[]>;
  findById(id: string): Promise<ISandboxLease | null>;
  findAvailable(): Promise<ISandboxLease | null>;
  findByStatus(status: SandboxLeaseStatus): Promise<ISandboxLease[]>;
  findExpired(): Promise<ISandboxLease[]>;
  create(data: Omit<ISandboxLease, 'id' | 'createdAt' | 'updatedAt'>): Promise<ISandboxLease>;
  update(id: string, data: Partial<ISandboxLease>): Promise<ISandboxLease | null>;
  delete(id: string): Promise<boolean>;
  atomicAcquire(updates: Partial<ISandboxLease>): Promise<ISandboxLease | null>;
}

export class SandboxLeaseDaoDbImpl implements SandboxLeaseDao {
  private repository: SandboxLeaseRepository;

  constructor() {
    this.repository = new SandboxLeaseRepository();
  }

  private toModel(entity: SandboxLease): ISandboxLease {
    return {
      id: entity.id,
      provider: entity.provider as ISandboxLease['provider'],
      containerName: entity.containerName,
      status: entity.status as SandboxLeaseStatus,
      sshTunnelPort: entity.sshTunnelPort ?? undefined,
      testSessionId: entity.testSessionId ?? undefined,
      leasedAt: entity.leasedAt?.toISOString(),
      expiresAt: entity.expiresAt?.toISOString(),
      lastResetAt: entity.lastResetAt?.toISOString(),
      errorMessage: entity.errorMessage ?? undefined,
      createdAt: entity.createdAt.toISOString(),
      updatedAt: entity.updatedAt.toISOString(),
    };
  }

  async findAll(): Promise<ISandboxLease[]> {
    return (await this.repository.findAll()).map((e) => this.toModel(e));
  }

  async findById(id: string): Promise<ISandboxLease | null> {
    const entity = await this.repository.findById(id);
    return entity ? this.toModel(entity) : null;
  }

  async findAvailable(): Promise<ISandboxLease | null> {
    const entity = await this.repository.findAvailable();
    return entity ? this.toModel(entity) : null;
  }

  async findByStatus(status: SandboxLeaseStatus): Promise<ISandboxLease[]> {
    return (await this.repository.findByStatus(status)).map((e) => this.toModel(e));
  }

  async findExpired(): Promise<ISandboxLease[]> {
    return (await this.repository.findExpired()).map((e) => this.toModel(e));
  }

  async create(data: Omit<ISandboxLease, 'id' | 'createdAt' | 'updatedAt'>): Promise<ISandboxLease> {
    const entity = await this.repository.create({
      provider: data.provider,
      containerName: data.containerName,
      status: data.status,
      sshTunnelPort: data.sshTunnelPort,
      testSessionId: data.testSessionId,
      leasedAt: data.leasedAt ? new Date(data.leasedAt) : undefined,
      expiresAt: data.expiresAt ? new Date(data.expiresAt) : undefined,
      lastResetAt: data.lastResetAt ? new Date(data.lastResetAt) : undefined,
      errorMessage: data.errorMessage,
    } as any);
    return this.toModel(entity);
  }

  async update(id: string, data: Partial<ISandboxLease>): Promise<ISandboxLease | null> {
    const updates: any = { ...data };
    for (const field of ['testSessionId', 'leasedAt', 'expiresAt', 'lastResetAt', 'errorMessage']) {
      if (field in updates && updates[field] === undefined) updates[field] = null;
    }
    if (data.leasedAt) updates.leasedAt = new Date(data.leasedAt);
    if (data.expiresAt) updates.expiresAt = new Date(data.expiresAt);
    if (data.lastResetAt) updates.lastResetAt = new Date(data.lastResetAt);
    const entity = await this.repository.update(id, updates);
    return entity ? this.toModel(entity) : null;
  }

  async delete(id: string): Promise<boolean> {
    return this.repository.delete(id);
  }

  async atomicAcquire(updates: Partial<ISandboxLease>): Promise<ISandboxLease | null> {
    const mapped: any = { ...updates };
    if (updates.leasedAt) mapped.leasedAt = new Date(updates.leasedAt);
    if (updates.expiresAt) mapped.expiresAt = new Date(updates.expiresAt);
    const entity = await this.repository.atomicAcquire(mapped);
    return entity ? this.toModel(entity) : null;
  }
}

export class SandboxLeaseDaoMemImpl implements SandboxLeaseDao {
  private store = new Map<string, ISandboxLease>();
  private _acquireLock: Promise<void> = Promise.resolve();

  async findAll(): Promise<ISandboxLease[]> {
    return Array.from(this.store.values());
  }

  async findById(id: string): Promise<ISandboxLease | null> {
    return this.store.get(id) ?? null;
  }

  async findAvailable(): Promise<ISandboxLease | null> {
    return Array.from(this.store.values()).find((l) => l.status === 'available') ?? null;
  }

  async findByStatus(status: SandboxLeaseStatus): Promise<ISandboxLease[]> {
    return Array.from(this.store.values()).filter((l) => l.status === status);
  }

  async findExpired(): Promise<ISandboxLease[]> {
    const now = new Date().toISOString();
    return Array.from(this.store.values()).filter(
      (l) => l.status === 'leased' && l.expiresAt && l.expiresAt < now,
    );
  }

  async create(data: Omit<ISandboxLease, 'id' | 'createdAt' | 'updatedAt'>): Promise<ISandboxLease> {
    const now = new Date().toISOString();
    const lease: ISandboxLease = { ...data, id: randomUUID(), createdAt: now, updatedAt: now };
    this.store.set(lease.id, lease);
    return lease;
  }

  async update(id: string, data: Partial<ISandboxLease>): Promise<ISandboxLease | null> {
    const existing = this.store.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...data, updatedAt: new Date().toISOString() };
    this.store.set(id, updated);
    return updated;
  }

  async delete(id: string): Promise<boolean> {
    return this.store.delete(id);
  }

  async atomicAcquire(updates: Partial<ISandboxLease>): Promise<ISandboxLease | null> {
    let release!: () => void;
    const acquired = new Promise<void>((r) => (release = r));
    const prev = this._acquireLock;
    this._acquireLock = acquired;
    try {
      await prev;
      const lease = await this.findAvailable();
      if (!lease) return null;
      return this.update(lease.id, updates);
    } finally {
      release();
    }
  }
}
