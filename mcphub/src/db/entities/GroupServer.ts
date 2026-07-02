import { Entity, ManyToOne, JoinColumn, PrimaryColumn, Column } from 'typeorm';
import { Group } from './Group.js';
import { Server } from './Server.js';

@Entity({ name: 'group_servers' })
export class GroupServer {
  @PrimaryColumn({ name: 'group_id', type: 'uuid' })
  groupId: string;

  @PrimaryColumn({ name: 'server_id', type: 'uuid' })
  serverId: string;

  @ManyToOne(() => Group, (g) => g.groupServers, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  group?: Group;

  // FK on the server's immutable id (not its renameable name): renaming a server no
  // longer requires cascading an UPDATE into group_servers, the join just reflects it.
  @ManyToOne(() => Server, { onDelete: 'CASCADE', eager: true })
  @JoinColumn({ name: 'server_id' })
  server?: Server;

  @Column({ type: 'int', default: 0 })
  position: number;

  @Column({ type: 'simple-json', nullable: true })
  tools?: string[] | null;

  @Column({ type: 'simple-json', nullable: true })
  prompts?: string[] | null;

  @Column({ type: 'simple-json', nullable: true })
  resources?: string[] | null;
}

export default GroupServer;
