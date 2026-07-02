import { GroupDao } from './index.js';
import { IGroup, IGroupServerConfig } from '../types/index.js';
import { GroupRepository, GsInput } from '../db/repositories/GroupRepository.js';
import { Group } from '../db/entities/Group.js';

export class GroupDaoDbImpl implements GroupDao {
  private repository: GroupRepository;

  constructor() {
    this.repository = new GroupRepository();
  }

  private toGroup(entity: Group): IGroup {
    return {
      id: entity.id,
      name: entity.name,
      description: entity.description,
      servers: (entity.groupServers ?? [])
        .filter((gs) => gs.server)
        .sort((a, b) => a.position - b.position)
        .map((gs) => {
          const cfg: IGroupServerConfig = { name: gs.server!.name };
          if (gs.tools) cfg.tools = gs.tools;
          if (gs.prompts) cfg.prompts = gs.prompts;
          if (gs.resources) cfg.resources = gs.resources;
          return cfg;
        }),
      owner: entity.owner,
    };
  }

  private serversToGsInput(servers: IGroup['servers']): GsInput[] {
    const list = Array.isArray(servers) ? servers : [];
    return list.map((s, idx) => {
      if (typeof s === 'string') {
        return { serverName: s, position: idx, tools: null, prompts: null, resources: null };
      }
      return {
        serverName: s.name,
        position: idx,
        tools: !s.tools || s.tools === 'all' ? null : (s.tools as string[]),
        prompts: !s.prompts || s.prompts === 'all' ? null : (s.prompts as string[]),
        resources: !s.resources || s.resources === 'all' ? null : (s.resources as string[]),
      };
    });
  }

  async findAll(): Promise<IGroup[]> {
    const groups = await this.repository.findAll();
    return groups.map((g) => this.toGroup(g));
  }

  async findById(id: string): Promise<IGroup | null> {
    const group = await this.repository.findById(id);
    return group ? this.toGroup(group) : null;
  }

  async create(entity: Omit<IGroup, 'id'>): Promise<IGroup> {
    const group = await this.repository.create(
      { name: entity.name, description: entity.description, owner: entity.owner },
      this.serversToGsInput(entity.servers),
    );
    return this.toGroup(group);
  }

  async update(id: string, entity: Partial<IGroup>): Promise<IGroup | null> {
    const servers = entity.servers !== undefined ? this.serversToGsInput(entity.servers) : undefined;
    const group = await this.repository.update(
      id,
      { name: entity.name, description: entity.description, owner: entity.owner },
      servers,
    );
    return group ? this.toGroup(group) : null;
  }

  async delete(id: string): Promise<boolean> {
    return await this.repository.delete(id);
  }

  async exists(id: string): Promise<boolean> {
    return await this.repository.exists(id);
  }

  async count(): Promise<number> {
    return await this.repository.count();
  }

  async findByOwner(owner: string): Promise<IGroup[]> {
    const groups = await this.repository.findByOwner(owner);
    return groups.map((g) => this.toGroup(g));
  }

  async findByServer(serverName: string): Promise<IGroup[]> {
    const groups = await this.repository.findByServer(serverName);
    return groups.map((g) => this.toGroup(g));
  }

  async addServerToGroup(groupId: string, serverName: string): Promise<boolean> {
    const group = await this.repository.findById(groupId);
    if (!group) return false;
    await this.repository.addServerToGroup(groupId, serverName);
    return true;
  }

  async removeServerFromGroup(groupId: string, serverName: string): Promise<boolean> {
    const group = await this.repository.findById(groupId);
    if (!group) return false;
    await this.repository.removeServerFromGroup(groupId, serverName);
    return true;
  }

  async updateServers(groupId: string, servers: string[] | IGroup['servers']): Promise<boolean> {
    const result = await this.repository.update(
      groupId,
      {},
      this.serversToGsInput(servers as IGroup['servers']),
    );
    return result !== null;
  }

  async findByName(name: string): Promise<IGroup | null> {
    const group = await this.repository.findByName(name);
    return group ? this.toGroup(group) : null;
  }

  async updateServerName(oldName: string, newName: string): Promise<number> {
    return await this.repository.updateServerName(oldName, newName);
  }

  async removeServerFromAllGroups(serverName: string): Promise<number> {
    return await this.repository.deleteAllByServerName(serverName);
  }
}
