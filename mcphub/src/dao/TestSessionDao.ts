import { randomUUID } from 'node:crypto';
import { ITestSession, TestSessionStatus, ToolCallRecord } from '../types/index.js';
import { TestSessionRepository } from '../db/repositories/TestSessionRepository.js';
import { TestSession } from '../db/entities/TestSession.js';

export interface TestSessionDao {
  findAll(): Promise<ITestSession[]>;
  findById(id: string): Promise<ITestSession | null>;
  findByStatus(status: TestSessionStatus): Promise<ITestSession[]>;
  create(data: Omit<ITestSession, 'id' | 'createdAt' | 'updatedAt'>): Promise<ITestSession>;
  update(id: string, data: Partial<ITestSession>): Promise<ITestSession | null>;
  delete(id: string): Promise<boolean>;
}

export class TestSessionDaoDbImpl implements TestSessionDao {
  private repository: TestSessionRepository;

  constructor() {
    this.repository = new TestSessionRepository();
  }

  private toModel(entity: TestSession): ITestSession {
    return {
      id: entity.id,
      modelId: entity.modelId,
      skillName: entity.skillName,
      builtinPromptId: entity.builtinPromptId,
      groupId: entity.groupId,
      sandboxEnabled: entity.sandboxEnabled,
      sandboxLeaseId: entity.sandboxLeaseId,
      sandboxProvider: entity.sandboxProvider as ITestSession['sandboxProvider'],
      status: entity.status as TestSessionStatus,
      logs: entity.logs,
      result: entity.result,
      toolCalls: entity.toolCalls ? (JSON.parse(entity.toolCalls) as ToolCallRecord[]) : undefined,
      selfScoreResults: entity.selfScoreResults,
      selfScoredAt: entity.selfScoredAt?.toISOString(),
      startedAt: entity.startedAt?.toISOString(),
      finishedAt: entity.finishedAt?.toISOString(),
      createdAt: entity.createdAt.toISOString(),
      updatedAt: entity.updatedAt.toISOString(),
    };
  }

  async findAll(): Promise<ITestSession[]> {
    return (await this.repository.findAll()).map((e) => this.toModel(e));
  }

  async findById(id: string): Promise<ITestSession | null> {
    const entity = await this.repository.findById(id);
    return entity ? this.toModel(entity) : null;
  }

  async findByStatus(status: TestSessionStatus): Promise<ITestSession[]> {
    return (await this.repository.findByStatus(status)).map((e) => this.toModel(e));
  }

  async create(data: Omit<ITestSession, 'id' | 'createdAt' | 'updatedAt'>): Promise<ITestSession> {
    const entity = await this.repository.create({
      modelId: data.modelId,
      skillName: data.skillName,
      builtinPromptId: data.builtinPromptId,
      groupId: data.groupId,
      sandboxEnabled: data.sandboxEnabled,
      sandboxLeaseId: data.sandboxLeaseId,
      sandboxProvider: data.sandboxProvider,
      status: data.status,
      logs: data.logs,
      result: data.result,
      startedAt: data.startedAt ? new Date(data.startedAt) : undefined,
      finishedAt: data.finishedAt ? new Date(data.finishedAt) : undefined,
    } as any);
    return this.toModel(entity);
  }

  async update(id: string, data: Partial<ITestSession>): Promise<ITestSession | null> {
    const updates: any = { ...data };
    if (data.startedAt) updates.startedAt = new Date(data.startedAt);
    if (data.finishedAt) updates.finishedAt = new Date(data.finishedAt);
    if (data.selfScoredAt) updates.selfScoredAt = new Date(data.selfScoredAt);
    if (data.toolCalls !== undefined) updates.toolCalls = JSON.stringify(data.toolCalls);
    const entity = await this.repository.update(id, updates);
    return entity ? this.toModel(entity) : null;
  }

  async delete(id: string): Promise<boolean> {
    return this.repository.delete(id);
  }
}

export class TestSessionDaoMemImpl implements TestSessionDao {
  private store = new Map<string, ITestSession>();

  async findAll(): Promise<ITestSession[]> {
    return Array.from(this.store.values());
  }

  async findById(id: string): Promise<ITestSession | null> {
    return this.store.get(id) ?? null;
  }

  async findByStatus(status: TestSessionStatus): Promise<ITestSession[]> {
    return Array.from(this.store.values()).filter((s) => s.status === status);
  }

  async create(data: Omit<ITestSession, 'id' | 'createdAt' | 'updatedAt'>): Promise<ITestSession> {
    const now = new Date().toISOString();
    const session: ITestSession = { ...data, id: randomUUID(), createdAt: now, updatedAt: now };
    this.store.set(session.id, session);
    return session;
  }

  async update(id: string, data: Partial<ITestSession>): Promise<ITestSession | null> {
    const existing = this.store.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...data, updatedAt: new Date().toISOString() };
    this.store.set(id, updated);
    return updated;
  }

  async delete(id: string): Promise<boolean> {
    return this.store.delete(id);
  }
}
