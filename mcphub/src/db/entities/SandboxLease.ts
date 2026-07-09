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
import { TestSession } from './TestSession.js';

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

  // Local SSH tunnel port that reaches this container (see
  // scripts/sandbox-ssh-tunnels.sh) — assigned once at provisioning time so the
  // tunnel script and the backend both read the same container->port mapping
  // straight from this table instead of a hand-maintained env var.
  @Column({ type: 'integer', nullable: true, name: 'ssh_tunnel_port' })
  sshTunnelPort?: number;

  @Column({ type: 'uuid', nullable: true, name: 'test_session_id' })
  testSessionId?: string;

  @ManyToOne(() => TestSession, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'test_session_id' })
  testSession?: TestSession;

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
