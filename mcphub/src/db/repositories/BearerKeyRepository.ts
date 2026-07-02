import { In, Repository } from 'typeorm';
import { BearerKey } from '../entities/BearerKey.js';
import { BearerKeyGroup } from '../entities/BearerKeyGroup.js';
import { Group } from '../entities/Group.js';
import { getAppDataSource } from '../connection.js';
import { withDbRetry, RetryOptions } from '../../utils/dbRetry.js';

// Default retry options
const DEFAULT_RETRY_OPTIONS: RetryOptions = {
  maxRetries: 3,
  initialDelayMs: 500,
  maxDelayMs: 10000,
  backoffMultiplier: 2,
  jitter: true,
};

type BearerKeyCreateData = Omit<
  BearerKey,
  'id' | 'createdAt' | 'updatedAt' | 'groupLinks'
> & {
  allowedGroups?: string[];
};

type BearerKeyUpdateData = Partial<
  Omit<BearerKey, 'id' | 'createdAt' | 'updatedAt' | 'groupLinks'>
> & {
  allowedGroups?: string[];
};

/**
 * Repository for BearerKey entity with automatic retry logic
 */
export class BearerKeyRepository {
  private repository: Repository<BearerKey>;
  private retryOptions: RetryOptions;

  constructor(retryOptions?: RetryOptions) {
    this.repository = getAppDataSource().getRepository(BearerKey);
    this.retryOptions = { ...DEFAULT_RETRY_OPTIONS, ...retryOptions };
  }

  /**
   * Execute an operation with retry logic
   */
  private async withRetry<T>(operation: () => Promise<T>, operationName: string): Promise<T> {
    return withDbRetry(operation, {
      ...this.retryOptions,
      operationName: `BearerKeyRepository.${operationName}`,
    });
  }

  private async resolveAllowedGroupIds(groupRefs?: string[]): Promise<string[]> {
    if (!groupRefs || groupRefs.length === 0) {
      return [];
    }

    const normalizedRefs = Array.from(
      new Set(groupRefs.map((groupRef) => groupRef.trim()).filter(Boolean)),
    );
    if (normalizedRefs.length === 0) {
      return [];
    }

    const groupRepository = getAppDataSource().getRepository(Group);
    const groups = await groupRepository.find({
      where: [{ id: In(normalizedRefs) }, { name: In(normalizedRefs) }],
    });
    const groupsByRef = new Map<string, Group>();
    for (const group of groups) {
      groupsByRef.set(group.id, group);
      groupsByRef.set(group.name, group);
    }

    const resolvedIds: string[] = [];
    const seenIds = new Set<string>();
    for (const groupRef of normalizedRefs) {
      const group = groupsByRef.get(groupRef);
      if (group && !seenIds.has(group.id)) {
        resolvedIds.push(group.id);
        seenIds.add(group.id);
      }
    }
    return resolvedIds;
  }

  /**
   * Find all bearer keys
   */
  async findAll(): Promise<BearerKey[]> {
    return this.withRetry(() => this.repository.find({ order: { createdAt: 'ASC' } }), 'findAll');
  }

  /**
   * Count bearer keys
   */
  async count(): Promise<number> {
    return this.withRetry(() => this.repository.count(), 'count');
  }

  /**
   * Find bearer key by id
   */
  async findById(id: string): Promise<BearerKey | null> {
    return this.withRetry(() => this.repository.findOne({ where: { id } }), 'findById');
  }

  /**
   * Find bearer key by token value
   */
  async findByToken(token: string): Promise<BearerKey | null> {
    return this.withRetry(() => this.repository.findOne({ where: { token } }), 'findByToken');
  }

  async findByOwner(owner: string): Promise<BearerKey[]> {
    return this.withRetry(
      () => this.repository.find({ where: { kind: 'user', owner }, order: { createdAt: 'ASC' } }),
      'findByOwner',
    );
  }

  /**
   * Create a new bearer key
   */
  async create(data: BearerKeyCreateData): Promise<BearerKey> {
    return this.withRetry(async () => {
      const { allowedGroups, ...keyData } = data;
      const groupIds = await this.resolveAllowedGroupIds(allowedGroups);
      const savedId = await this.repository.manager.transaction(async (manager) => {
        const entity = manager.create(BearerKey, keyData);
        const saved = await manager.save(BearerKey, entity);
        if (groupIds.length > 0) {
          await manager.save(
            BearerKeyGroup,
            groupIds.map((groupId) => manager.create(BearerKeyGroup, { bearerKeyId: saved.id, groupId })),
          );
        }
        return saved.id;
      });
      return (await this.findById(savedId))!;
    }, 'create');
  }

  /**
   * Update an existing bearer key
   */
  async update(
    id: string,
    updates: BearerKeyUpdateData,
  ): Promise<BearerKey | null> {
    return this.withRetry(async () => {
      const { allowedGroups, ...keyUpdates } = updates;
      const groupIds =
        allowedGroups !== undefined ? await this.resolveAllowedGroupIds(allowedGroups) : undefined;

      const found = await this.repository.manager.transaction(async (manager) => {
        const existing = await manager.findOne(BearerKey, { where: { id } });
        if (!existing) return false;
        const merged = manager.merge(BearerKey, existing, keyUpdates as any);
        await manager.save(BearerKey, merged);
        if (groupIds !== undefined) {
          await manager.delete(BearerKeyGroup, { bearerKeyId: id });
          if (groupIds.length > 0) {
            await manager.save(
              BearerKeyGroup,
              groupIds.map((groupId) => manager.create(BearerKeyGroup, { bearerKeyId: id, groupId })),
            );
          }
        }
        return true;
      });
      if (!found) return null;
      return this.findById(id);
    }, 'update');
  }

  /**
   * Delete a bearer key
   */
  async delete(id: string): Promise<boolean> {
    return this.withRetry(async () => {
      const result = await this.repository.delete({ id });
      return (result.affected ?? 0) > 0;
    }, 'delete');
  }

  async deleteByOwner(owner: string): Promise<number> {
    return this.withRetry(async () => {
      const result = await this.repository.delete({ kind: 'user', owner });
      return result.affected ?? 0;
    }, 'deleteByOwner');
  }
}

export default BearerKeyRepository;
