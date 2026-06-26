import { Repository } from 'typeorm';
import { TestSession } from '../entities/TestSession.js';
import { getAppDataSource } from '../connection.js';

export class TestSessionRepository {
  private repository: Repository<TestSession>;

  constructor() {
    this.repository = getAppDataSource().getRepository(TestSession);
  }

  async findAll(): Promise<TestSession[]> {
    return this.repository.find({ order: { createdAt: 'DESC' } });
  }

  async findById(id: string): Promise<TestSession | null> {
    return this.repository.findOne({ where: { id } });
  }

  async findByStatus(status: string): Promise<TestSession[]> {
    return this.repository.find({ where: { status }, order: { createdAt: 'DESC' } });
  }

  async create(
    data: Omit<TestSession, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TestSession> {
    const entity = this.repository.create(data);
    return this.repository.save(entity);
  }

  async update(id: string, updates: Partial<TestSession>): Promise<TestSession | null> {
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
