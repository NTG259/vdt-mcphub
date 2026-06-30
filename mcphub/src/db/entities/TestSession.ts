import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity({ name: 'test_sessions' })
@Index(['status'])
@Index(['groupId'])
export class TestSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255, name: 'model_id' })
  modelId: string;

  @Column({ type: 'varchar', length: 255, name: 'skill_name' })
  skillName: string;

  @Column({ type: 'varchar', length: 36, name: 'group_id' })
  groupId: string;

  @Column({ type: 'varchar', length: 36, nullable: true, name: 'sandbox_lease_id' })
  sandboxLeaseId?: string;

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
