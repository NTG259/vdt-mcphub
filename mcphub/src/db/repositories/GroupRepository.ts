import { DeepPartial, In, Repository } from 'typeorm';
import { Group } from '../entities/Group.js';
import { GroupServer } from '../entities/GroupServer.js';
import { Server } from '../entities/Server.js';
import { getAppDataSource } from '../connection.js';

export type GsInput = {
  serverName: string;
  position: number;
  tools?: string[] | null;
  prompts?: string[] | null;
  resources?: string[] | null;
};

type ResolvedGsInput = {
  serverId: string;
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
    const server = await getAppDataSource()
      .getRepository(Server)
      .findOne({ where: { name: serverName } });
    if (!server) return [];

    const rows = await this.gsRepository
      .createQueryBuilder('gs')
      .select('gs.group_id', 'groupId')
      .where('gs.server_id = :serverId', { serverId: server.id })
      .getRawMany<{ groupId: string }>();

    if (rows.length === 0) return [];
    return this.repository.findBy({ id: In(rows.map((r) => r.groupId)) });
  }

  // GsInput speaks in server names (the cross-mode identifier shared with JSON-file
  // storage); resolve to the real FK target (servers.id) here at the DB boundary.
  // Names that no longer match an existing server are dropped rather than failing the
  // whole group write, mirroring BearerKeyRepository's tolerant ref resolution.
  private async resolveServerIds(servers: GsInput[]): Promise<ResolvedGsInput[]> {
    if (servers.length === 0) return [];
    const names = Array.from(new Set(servers.map((s) => s.serverName)));
    const found = await getAppDataSource().getRepository(Server).find({ where: { name: In(names) } });
    const idByName = new Map(found.map((s) => [s.name, s.id]));

    const resolved: ResolvedGsInput[] = [];
    for (const s of servers) {
      const serverId = idByName.get(s.serverName);
      if (!serverId) continue;
      resolved.push({
        serverId,
        position: s.position,
        tools: s.tools,
        prompts: s.prompts,
        resources: s.resources,
      });
    }
    return resolved;
  }

  async create(
    group: Omit<Group, 'id' | 'createdAt' | 'updatedAt' | 'groupServers'>,
    servers: GsInput[] = [],
  ): Promise<Group> {
    const resolved = await this.resolveServerIds(servers);
    const savedId = await this.repository.manager.transaction(async (manager) => {
      const newGroup = manager.create(Group, group as DeepPartial<Group>);
      const saved = await manager.save(Group, newGroup);
      if (resolved.length > 0) {
        await manager.save(
          GroupServer,
          resolved.map((s) => manager.create(GroupServer, { groupId: saved.id, ...s })),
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
    const resolved = servers !== undefined ? await this.resolveServerIds(servers) : undefined;
    const found = await this.repository.manager.transaction(async (manager) => {
      const group = await manager.findOne(Group, { where: { id } });
      if (!group) return false;
      manager.merge(Group, group, groupData as any);
      await manager.save(Group, group);
      if (resolved !== undefined) {
        await manager.delete(GroupServer, { groupId: id });
        if (resolved.length > 0) {
          await manager.save(
            GroupServer,
            resolved.map((s) => manager.create(GroupServer, { groupId: id, ...s })),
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
    const server = await getAppDataSource()
      .getRepository(Server)
      .findOne({ where: { name: serverName } });
    if (!server) return;

    const existing = await this.gsRepository.findOne({ where: { groupId, serverId: server.id } });
    if (existing) return;
    const position = await this.gsRepository.count({ where: { groupId } });
    await this.gsRepository.save(
      this.gsRepository.create({
        groupId,
        serverId: server.id,
        position,
        tools: gsInput?.tools ?? null,
        prompts: gsInput?.prompts ?? null,
        resources: gsInput?.resources ?? null,
      }),
    );
  }

  async removeServerFromGroup(groupId: string, serverName: string): Promise<void> {
    const server = await getAppDataSource()
      .getRepository(Server)
      .findOne({ where: { name: serverName } });
    if (!server) return;
    await this.gsRepository.delete({ groupId, serverId: server.id });
  }

  // server_id is immutable, so a server rename needs no fixup here anymore — the
  // FK join already reflects servers.name on the next read.
  async updateServerName(_oldName: string, _newName: string): Promise<number> {
    return 0;
  }

  // group_servers.server_id → servers.id is ON DELETE CASCADE, so by the time this is
  // called (after the server row is deleted) the matching rows are already gone.
  async deleteAllByServerName(_serverName: string): Promise<number> {
    return 0;
  }
}

export default GroupRepository;
