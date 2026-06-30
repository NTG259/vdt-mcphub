import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToMany,
  JoinTable,
} from 'typeorm';
import { BuiltinResource } from './BuiltinResource.js';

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

  @Column({ type: 'boolean', default: true })
  enabled: boolean;

  @Column({ type: 'varchar', length: 32, nullable: true })
  type?: string;

  @ManyToMany(() => BuiltinResource, { eager: true })
  @JoinTable({
    name: 'builtin_prompt_resources',
    joinColumn: { name: 'prompt_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'resource_id', referencedColumnName: 'id' },
  })
  resources?: BuiltinResource[];

  @Column({ type: 'simple-json', nullable: true })
  tags?: string[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updatedAt: Date;
}

export default BuiltinPrompt;
