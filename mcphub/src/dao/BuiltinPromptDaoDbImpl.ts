import { BuiltinPromptDao } from './BuiltinPromptDao.js';
import { BuiltinPrompt as BuiltinPromptModel, ExpectedOutputCriterion } from '../types/index.js';
import { BuiltinPromptRepository } from '../db/repositories/BuiltinPromptRepository.js';
import { BuiltinResourceRepository } from '../db/repositories/BuiltinResourceRepository.js';

// expectedOutput is stored as raw JSON text and parsed here (not via TypeORM's
// simple-json column type) so rows written before this field became a
// structured criteria list — when it was still a free-text string — degrade
// to "no criteria" instead of throwing and breaking the whole prompts list.
function parseExpectedOutput(raw?: string): ExpectedOutputCriterion[] | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExpectedOutputCriterion[]) : undefined;
  } catch {
    console.warn('Discarding unparseable legacy expectedOutput value (pre-dates structured criteria format)');
    return undefined;
  }
}

/**
 * Database-backed BuiltinPrompt DAO implementation.
 */
export class BuiltinPromptDaoDbImpl implements BuiltinPromptDao {
  private repository: BuiltinPromptRepository;
  private resourceRepository: BuiltinResourceRepository;

  constructor() {
    this.repository = new BuiltinPromptRepository();
    this.resourceRepository = new BuiltinResourceRepository();
  }

  private toModel(
    entity: import('../db/entities/BuiltinPrompt.js').BuiltinPrompt,
  ): BuiltinPromptModel {
    return {
      id: entity.id,
      name: entity.name,
      title: entity.title,
      description: entity.description,
      template: entity.template,
      arguments: entity.arguments,
      expectedOutput: parseExpectedOutput(entity.expectedOutput),
      enabled: entity.enabled,
      type: entity.type as BuiltinPromptModel['type'],
      resources: entity.resourceLinks?.map((link) => link.resource?.uri).filter((uri): uri is string => !!uri),
      tags: entity.tags,
      owner: entity.owner,
      // Legacy rows synced before this column existed default to 'public' at the DB
      // level; this fallback also covers any in-memory entity missing the field.
      visibility: (entity.visibility as BuiltinPromptModel['visibility']) ?? 'public',
    };
  }

  private async resolveResourceIds(uris?: string[]): Promise<string[]> {
    if (!uris || uris.length === 0) return [];
    const resources = await this.resourceRepository.findByUris(uris);
    return resources.map((r) => r.id);
  }

  async findAll(): Promise<BuiltinPromptModel[]> {
    const entities = await this.repository.findAll();
    return entities.map((e) => this.toModel(e));
  }

  async findEnabled(): Promise<BuiltinPromptModel[]> {
    const entities = await this.repository.findEnabled();
    return entities.map((e) => this.toModel(e));
  }

  async findById(id: string): Promise<BuiltinPromptModel | null> {
    const entity = await this.repository.findById(id);
    return entity ? this.toModel(entity) : null;
  }

  async findByName(name: string): Promise<BuiltinPromptModel | null> {
    const entity = await this.repository.findByName(name);
    return entity ? this.toModel(entity) : null;
  }

  async create(data: Omit<BuiltinPromptModel, 'id'>): Promise<BuiltinPromptModel> {
    const existing = await this.repository.findByName(data.name);
    if (existing) {
      throw new Error(`Builtin prompt with name '${data.name}' already exists`);
    }

    const resourceIds = await this.resolveResourceIds(data.resources);

    const entity = await this.repository.create({
      name: data.name,
      title: data.title,
      description: data.description,
      template: data.template,
      arguments: data.arguments,
      expectedOutput: data.expectedOutput ? JSON.stringify(data.expectedOutput) : undefined,
      enabled: data.enabled !== undefined ? data.enabled : true,
      type: data.type,
      resourceIds,
      tags: data.tags,
      owner: data.owner,
      visibility: data.visibility ?? 'private',
    } as any);

    return this.toModel(entity);
  }

  async update(
    id: string,
    data: Partial<Omit<BuiltinPromptModel, 'id'>>,
  ): Promise<BuiltinPromptModel | null> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      return null;
    }

    if (data.name !== undefined && data.name !== existing.name) {
      throw new Error(`Field 'name' is immutable and cannot be changed`);
    }

    const updatePayload: Record<string, unknown> = {};
    for (const key of ['title', 'description', 'template', 'arguments', 'enabled', 'type', 'tags', 'owner', 'visibility'] as const) {
      if ((data as any)[key] === undefined) continue;
      updatePayload[key] = (data as any)[key] === null ? null : (data as any)[key];
    }
    if (data.expectedOutput !== undefined) {
      updatePayload['expectedOutput'] = data.expectedOutput === null ? null : JSON.stringify(data.expectedOutput);
    }

    if (data.resources !== undefined) {
      updatePayload['resourceIds'] = await this.resolveResourceIds(data.resources ?? []);
    }

    const updated = await this.repository.update(id, updatePayload as any);

    return updated ? this.toModel(updated) : null;
  }

  async delete(id: string): Promise<boolean> {
    return await this.repository.delete(id);
  }
}
