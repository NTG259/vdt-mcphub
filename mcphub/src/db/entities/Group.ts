import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { GroupServer } from './GroupServer.js';
import { User } from './User.js';

@Entity({ name: 'groups' })
export class Group {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  name: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @OneToMany(() => GroupServer, (gs) => gs.group, { eager: true, cascade: true })
  groupServers: GroupServer[];

  @Column({ type: 'uuid', nullable: true })
  owner?: string;

  // Deleting the owning user must not delete their groups — SET NULL keeps the group
  // (now ownerless) so admins can reassign/reclaim it instead of losing MCP endpoints.
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'owner' })
  ownerUser?: User;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updatedAt: Date;
}

export default Group;
