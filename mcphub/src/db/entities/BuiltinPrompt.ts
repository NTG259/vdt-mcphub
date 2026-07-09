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
import { BuiltinPromptResource } from './BuiltinPromptResource.js';
import { User } from './User.js';

/**
 * Built-in prompt entity for database storage
 */
@Entity({ name: 'builtin_prompts' })
export class BuiltinPrompt {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  name: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  title?: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ type: 'text' })
  template: string;

  @Column({ type: 'simple-json', nullable: true })
  arguments?: Array<{
    name: string;
    title?: string;
    description?: string;
    required?: boolean;
  }>;

  // Stored as raw JSON text (not 'simple-json') and parsed manually in
  // BuiltinPromptDaoDbImpl — this column previously held a free-text string
  // (pre-dating the structured-criteria format), and simple-json's automatic
  // JSON.parse on read would throw on that legacy content instead of degrading
  // gracefully.
  @Column({ type: 'text', nullable: true, name: 'expected_output' })
  expectedOutput?: string;

  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @Column({ type: 'varchar', length: 32, nullable: true })
  type?: string;

  @OneToMany(() => BuiltinPromptResource, (bpr) => bpr.prompt, { eager: true })
  resourceLinks?: BuiltinPromptResource[];

  @Column({ type: 'simple-json', nullable: true })
  tags?: string[];

  @Column({ type: 'uuid', nullable: true })
  owner?: string;

  // Deleting the owning user must not delete their skills/templates — SET NULL keeps the
  // content (now ownerless) so admins can reassign/reclaim it instead of losing it.
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'owner' })
  ownerUser?: User;

  // Per-item visibility for non-admin users.
  //   'private' — only the owner (or admins) can see/use this skill or template.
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

export default BuiltinPrompt;
