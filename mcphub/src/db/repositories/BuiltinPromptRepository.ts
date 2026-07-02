import { Repository } from 'typeorm';
import { BuiltinPrompt } from '../entities/BuiltinPrompt.js';
import { BuiltinPromptResource } from '../entities/BuiltinPromptResource.js';
import { getAppDataSource } from '../connection.js';

type BuiltinPromptCreateData = Omit<
  BuiltinPrompt,
  'id' | 'createdAt' | 'updatedAt' | 'resourceLinks'
> & {
  resourceIds?: string[];
};

type BuiltinPromptUpdateData = Partial<
  Omit<BuiltinPrompt, 'id' | 'createdAt' | 'updatedAt' | 'resourceLinks'>
> & {
  resourceIds?: string[];
};

/**
 * Repository for BuiltinPrompt entity
 */
export class BuiltinPromptRepository {
  private repository: Repository<BuiltinPrompt>;

  constructor() {
    this.repository = getAppDataSource().getRepository(BuiltinPrompt);
  }

  async findAll(): Promise<BuiltinPrompt[]> {
    return await this.repository.find({ order: { createdAt: 'ASC' } });
  }

  async findEnabled(): Promise<BuiltinPrompt[]> {
    return await this.repository.find({ where: { enabled: true }, order: { createdAt: 'ASC' } });
  }

  async findById(id: string): Promise<BuiltinPrompt | null> {
    return await this.repository.findOne({ where: { id } });
  }

  async findByName(name: string): Promise<BuiltinPrompt | null> {
    return await this.repository.findOne({ where: { name } });
  }

  async create(data: BuiltinPromptCreateData): Promise<BuiltinPrompt> {
    const { resourceIds, ...promptData } = data;
    const savedId = await this.repository.manager.transaction(async (manager) => {
      const entity = manager.create(BuiltinPrompt, promptData);
      const saved = await manager.save(BuiltinPrompt, entity);
      if (resourceIds && resourceIds.length > 0) {
        await manager.save(
          BuiltinPromptResource,
          resourceIds.map((resourceId) =>
            manager.create(BuiltinPromptResource, { promptId: saved.id, resourceId }),
          ),
        );
      }
      return saved.id;
    });
    return (await this.findById(savedId))!;
  }

  async update(id: string, updates: BuiltinPromptUpdateData): Promise<BuiltinPrompt | null> {
    const { resourceIds, ...promptUpdates } = updates;
    const found = await this.repository.manager.transaction(async (manager) => {
      const existing = await manager.findOne(BuiltinPrompt, { where: { id } });
      if (!existing) return false;
      const merged = manager.merge(BuiltinPrompt, existing, promptUpdates as any);
      await manager.save(BuiltinPrompt, merged);
      if (resourceIds !== undefined) {
        await manager.delete(BuiltinPromptResource, { promptId: id });
        if (resourceIds.length > 0) {
          await manager.save(
            BuiltinPromptResource,
            resourceIds.map((resourceId) =>
              manager.create(BuiltinPromptResource, { promptId: id, resourceId }),
            ),
          );
        }
      }
      return true;
    });
    if (!found) return null;
    return this.findById(id);
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.repository.delete({ id });
    return (result.affected ?? 0) > 0;
  }
}

export default BuiltinPromptRepository;
