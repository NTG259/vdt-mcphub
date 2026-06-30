import { Entity, ManyToOne, JoinColumn, PrimaryColumn, Column } from 'typeorm';
import { Group } from './Group.js';

@Entity({ name: 'group_servers' })
export class GroupServer {
  @PrimaryColumn({ name: 'group_id', type: 'uuid' })
  groupId: string;

  @PrimaryColumn({ name: 'server_name', type: 'varchar', length: 255 })
  serverName: string;

  @ManyToOne(() => Group, (g) => g.groupServers, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  group?: Group;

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
