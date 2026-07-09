import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Group } from './Group.js';
import { SandboxLease } from './SandboxLease.js';
import { BuiltinPrompt } from './BuiltinPrompt.js';

@Entity({ name: 'test_sessions' })
@Index(['status'])
@Index(['groupId'])
export class TestSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255, name: 'model_id' })
  modelId: string;

  // Name snapshot at creation time — kept even if the skill is later renamed/deleted,
  // so past runs stay readable. builtinPromptId below is the live FK for lookups.
  @Column({ type: 'varchar', length: 255, name: 'skill_name' })
  skillName: string;

  @Column({ type: 'uuid', nullable: true, name: 'builtin_prompt_id' })
  builtinPromptId?: string;

  // SET NULL (not CASCADE): deleting the skill shouldn't erase the historical test
  // run record, only drop the now-dangling link to it.
  @ManyToOne(() => BuiltinPrompt, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'builtin_prompt_id' })
  builtinPrompt?: BuiltinPrompt;

  @Column({ type: 'uuid', name: 'group_id' })
  groupId: string;

  // A test session has no meaning once its group is gone — CASCADE instead of
  // leaving orphaned sessions that reference a deleted group's tools/servers.
  @ManyToOne(() => Group, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  group?: Group;

  @Column({ type: 'boolean', default: false, name: 'sandbox_enabled' })
  sandboxEnabled: boolean;

  @Column({ type: 'uuid', nullable: true, name: 'sandbox_lease_id' })
  sandboxLeaseId?: string;

  @ManyToOne(() => SandboxLease, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sandbox_lease_id' })
  sandboxLease?: SandboxLease;

  @Column({ type: 'varchar', length: 32, nullable: true, name: 'sandbox_provider' })
  sandboxProvider?: string;

  @Column({ type: 'varchar', length: 32, default: 'queued' })
  status: string;

  @Column({ type: 'text', nullable: true })
  logs?: string;

  @Column({ type: 'text', nullable: true })
  result?: string;

  @Column({ type: 'text', nullable: true, name: 'tool_calls' })
  toolCalls?: string;

  @Column({ type: 'simple-json', nullable: true, name: 'self_score_results' })
  selfScoreResults?: Array<{ name: string; required: boolean; passed: boolean; reasoning?: string }>;

  @Column({ type: 'timestamp', nullable: true, name: 'self_scored_at' })
  selfScoredAt?: Date;

  @Column({ type: 'timestamp', nullable: true, name: 'started_at' })
  startedAt?: Date;

  @Column({ type: 'timestamp', nullable: true, name: 'finished_at' })
  finishedAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updatedAt: Date;
}

export default TestSession;
