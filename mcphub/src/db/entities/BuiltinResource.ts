import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from './User.js';

/**
 * Built-in resource entity for database storage
 */
@Entity({ name: 'builtin_resources' })
export class BuiltinResource {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 1024, unique: true })
  uri: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  name?: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  mimeType?: string;

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @Column({ type: 'varchar', length: 32, default: 'static' })
  type: string;

  @Column({ type: 'boolean', default: false })
  sensitive: boolean;

  @Column({ type: 'uuid', nullable: true })
  owner?: string;

  // Deleting the owning user must not delete their resources — SET NULL keeps the
  // content (now ownerless) so admins can reassign/reclaim it instead of losing it.
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'owner' })
  ownerUser?: User;

  // Per-item visibility for non-admin users.
  //   'private' — only the owner (or admins) can see/use this resource.
  //   'public'  — every authenticated user can see it, and it is exposed via MCP.
  // Default is 'public' (not 'private' like Server) so pre-existing admin-authored
  // content keeps being exposed via MCP after this column is added.
  @Column({ type: 'varchar', length: 16, default: 'public' })
  visibility: 'private' | 'public';

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updatedAt: Date;
}

export default BuiltinResource;
