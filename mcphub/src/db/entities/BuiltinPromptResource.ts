import { Entity, ManyToOne, JoinColumn, PrimaryColumn } from 'typeorm';
import { BuiltinPrompt } from './BuiltinPrompt.js';
import { BuiltinResource } from './BuiltinResource.js';

@Entity({ name: 'builtin_prompt_resources' })
export class BuiltinPromptResource {
  @PrimaryColumn({ name: 'prompt_id', type: 'uuid' })
  promptId: string;

  @PrimaryColumn({ name: 'resource_id', type: 'uuid' })
  resourceId: string;

  @ManyToOne(() => BuiltinPrompt, (p) => p.resourceLinks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'prompt_id' })
  prompt?: BuiltinPrompt;

  @ManyToOne(() => BuiltinResource, { onDelete: 'CASCADE', eager: true })
  @JoinColumn({ name: 'resource_id' })
  resource?: BuiltinResource;
}

export default BuiltinPromptResource;
