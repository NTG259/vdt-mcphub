import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity({ name: 'sandbox_leases' })
@Index(['status'])
@Index(['testSessionId'])
export class SandboxLease {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 32, default: 'lxd' })
  provider: string;

  @Column({ type: 'varchar', length: 255, unique: true, name: 'container_name' })
  containerName: string;

  @Column({ type: 'varchar', length: 32, default: 'available' })
  status: string;

  @Column({ type: 'varchar', length: 36, nullable: true, name: 'test_session_id' })
  testSessionId?: string;

  @Column({ type: 'timestamp', nullable: true, name: 'leased_at' })
  leasedAt?: Date;

  @Column({ type: 'timestamp', nullable: true, name: 'expires_at' })
  expiresAt?: Date;

  @Column({ type: 'timestamp', nullable: true, name: 'last_reset_at' })
  lastResetAt?: Date;

  @Column({ type: 'text', nullable: true, name: 'error_message' })
  errorMessage?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updatedAt: Date;
}

export default SandboxLease;
