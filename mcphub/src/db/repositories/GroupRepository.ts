import { DeepPartial, In, Repository } from 'typeorm';
import { Group } from '../entities/Group.js';
import { GroupServer } from '../entities/GroupServer.js';
import { getAppDataSource } from '../connection.js';

export type GsInput = {
  serverName: string;
  position: number;
  tools?: string[] | null;
  prompts?: string[] | null;
  resources?: string[] | null;
};

export class GroupRepository {
  private repository: Repository<Group>;
  private gsRepository: Repository<GroupServer>;

  constructor() {
    this.repository = getAppDataSource().getRepository(Group);
    this.gsRepository = getAppDataSource().getRepository(GroupServer);
  }

  async findAll(): Promise<Group[]> {
    return await this.repository.find({ order: { createdAt: 'ASC' } });
  }

  async findById(id: string): Promise<Group | null> {
    return await this.repository.findOne({ where: { id } });
  }

  async findByName(name: string): Promise<Group | null> {
    return await this.repository.findOne({ where: { name } });
  }

  async findByOwner(owner: string): Promise<Group[]> {
    return await this.repository.find({ where: { owner }, order: { createdAt: 'ASC' } });
  }

  async findByServer(serverName: string): Promise<Group[]> {
    const rows = await this.gsRepository
      .createQueryBuilder('gs')
      .select('gs.group_id', 'groupId')
      .where('gs.server_name = :serverName', { serverName })
      .getRawMany<{ groupId: string }>();

    if (rows.length === 0) return [];
    return this.repository.findBy({ id: In(rows.map((r) => r.groupId)) });
  }

  async create(
    group: Omit<Group, 'id' | 'createdAt' | 'updatedAt' | 'groupServers'>,
    servers: GsInput[] = [],
  ): Promise<Group> {
    const savedId = await this.repository.manager.transaction(async (manager) => {
      const newGroup = manager.create(Group, group as DeepPartial<Group>);
      const saved = await manager.save(Group, newGroup);
      if (servers.length > 0) {
        await manager.save(
          GroupServer,
          servers.map((s) => manager.create(GroupServer, { groupId: saved.id, ...s })),
        );
      }
      return saved.id;
    });
    return (await this.findById(savedId))!;
  }

  async update(
    id: string,
    groupData: Partial<Omit<Group, 'groupServers'>>,
    servers?: GsInput[],
  ): Promise<Group | null> {
    const found = await this.repository.manager.transaction(async (manager) => {
      const group = await manager.findOne(Group, { where: { id } });
      if (!group) return false;
      manager.merge(Group, group, groupData as any);
      await manager.save(Group, group);
      if (servers !== undefined) {
        await manager.delete(GroupServer, { groupId: id });
        if (servers.length > 0) {
          await manager.save(
            GroupServer,
            servers.map((s) => manager.create(GroupServer, { groupId: id, ...s })),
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

  async exists(id: string): Promise<boolean> {
    return (await this.repository.count({ where: { id } })) > 0;
  }

  async existsByName(name: string): Promise<boolean> {
    return (await this.repository.count({ where: { name } })) > 0;
  }

  async count(): Promise<number> {
    return await this.repository.count();
  }

  async addServerToGroup(groupId: string, serverName: string, gsInput?: Partial<GsInput>): Promise<void> {
    const existing = await this.gsRepository.findOne({ where: { groupId, serverName } });
    if (existing) return;
    const position = await this.gsRepository.count({ where: { groupId } });
    await this.gsRepository.save(
      this.gsRepository.create({
        groupId,
        serverName,
        position,
        tools: gsInput?.tools ?? null,
        prompts: gsInput?.prompts ?? null,
        resources: gsInput?.resources ?? null,
      }),
    );
  }

  async removeServerFromGroup(groupId: string, serverName: string): Promise<void> {
    await this.gsRepository.delete({ groupId, serverName });
  }

  async updateServerName(oldName: string, newName: string): Promise<number> {
    const result = await this.gsRepository
      .createQueryBuilder()
      .update()
      .set({ serverName: newName })
      .where('server_name = :oldName', { oldName })
      .execute();
    return result.affected ?? 0;
  }

  async deleteAllByServerName(serverName: string): Promise<number> {
    const result = await this.gsRepository.delete({ serverName });
    return result.affected ?? 0;
  }
}

export default GroupRepository;
