import {
  Entity,
  Column,
  Index,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { BearerKeyGroup } from './BearerKeyGroup.js';
import { User } from './User.js';

/**
 * Bearer authentication key entity
 * Stores multiple bearer keys with per-key enable/disable and scoped access control
 */
// Approximates the old UQ_bearer_keys_scope_name index (kind, COALESCE(owner,''), lower(btrim(name))):
// TypeORM synchronize can't express functional/normalized indexes, so case/whitespace variants
// of the same name can still collide across rows where owner is NULL (NULL != NULL in a unique index).
@Entity({ name: 'bearer_keys' })
@Index(['kind', 'owner', 'name'], { unique: true })
export class BearerKey {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 512, unique: true })
  token: string;

  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @Column({ type: 'varchar', length: 20, default: 'system' })
  kind: 'system' | 'user';

  @Column({ type: 'uuid', nullable: true })
  owner?: string;

  // Deleting the owning user must not delete their keys — SET NULL keeps the key
  // (now ownerless) instead of silently revoking a still-valid credential.
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'owner' })
  ownerUser?: User;

  @Column({ type: 'varchar', length: 20, default: 'all' })
  accessType: 'all' | 'groups';

  @OneToMany(() => BearerKeyGroup, (bkg) => bkg.bearerKey, { eager: true })
  groupLinks?: BearerKeyGroup[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updatedAt: Date;
}

export default BearerKey;
