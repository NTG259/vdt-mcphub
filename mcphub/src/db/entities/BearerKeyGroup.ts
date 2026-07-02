import { Entity, ManyToOne, JoinColumn, PrimaryColumn } from 'typeorm';
import { BearerKey } from './BearerKey.js';
import { Group } from './Group.js';

@Entity({ name: 'bearer_key_groups' })
export class BearerKeyGroup {
  @PrimaryColumn({ name: 'bearer_key_id', type: 'uuid' })
  bearerKeyId: string;

  @PrimaryColumn({ name: 'group_id', type: 'uuid' })
  groupId: string;

  @ManyToOne(() => BearerKey, (bk) => bk.groupLinks, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'bearer_key_id' })
  bearerKey?: BearerKey;

  @ManyToOne(() => Group, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  group?: Group;
}

export default BearerKeyGroup;
