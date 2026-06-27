import { Repository } from 'typeorm';
import { SandboxLease } from '../entities/SandboxLease.js';
import { getAppDataSource } from '../connection.js';

export class SandboxLeaseRepository {
  private repository: Repository<SandboxLease>;

  constructor() {
    this.repository = getAppDataSource().getRepository(SandboxLease);
  }

  async findAll(): Promise<SandboxLease[]> {
    return this.repository.find({ order: { createdAt: 'ASC' } });
  }

  async findById(id: string): Promise<SandboxLease | null> {
    return this.repository.findOne({ where: { id } });
  }

  async findByContainerName(containerName: string): Promise<SandboxLease | null> {
    return this.repository.findOne({ where: { containerName } });
  }

  async findAvailable(): Promise<SandboxLease | null> {
    return this.repository.findOne({ where: { status: 'available' }, order: { createdAt: 'ASC' } });
  }

  async atomicAcquire(updates: Partial<SandboxLease>): Promise<SandboxLease | null> {
    return this.repository.manager.transaction(async (manager) => {
      const lease = await manager
        .createQueryBuilder(SandboxLease, 'lease')
        .where('lease.status = :status', { status: 'available' })
        .orderBy('lease.created_at', 'ASC')
        .setLock('pessimistic_partial_write')
        .limit(1)
        .getOne();

      if (!lease) return null;

      const merged = manager.merge(SandboxLease, lease, updates);
      return manager.save(SandboxLease, merged);
    });
  }

  async findByStatus(status: string): Promise<SandboxLease[]> {
    return this.repository.find({ where: { status }, order: { createdAt: 'ASC' } });
  }

  async findExpired(): Promise<SandboxLease[]> {
    return this.repository
      .createQueryBuilder('lease')
      .where('lease.status = :status', { status: 'leased' })
      .andWhere('lease.expires_at < :now', { now: new Date() })
      .getMany();
  }

  async create(data: Omit<SandboxLease, 'id' | 'createdAt' | 'updatedAt'>): Promise<SandboxLease> {
    const entity = this.repository.create(data);
    return this.repository.save(entity);
  }

  async update(id: string, updates: Partial<SandboxLease>): Promise<SandboxLease | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    const merged = this.repository.merge(existing, updates);
    return this.repository.save(merged);
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.repository.delete({ id });
    return (result.affected ?? 0) > 0;
  }
}
