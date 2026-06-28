import { AcquireSandboxInput, ExecCommandInput, ExecCommandResult, ISandboxLease } from '../../types/index.js';

export interface SandboxProvider {
  acquire(input: AcquireSandboxInput): Promise<ISandboxLease>;
  exec(leaseId: string, command: ExecCommandInput): Promise<ExecCommandResult>;
  writeFile(leaseId: string, path: string, content: string): Promise<void>;
  readFile(leaseId: string, path: string): Promise<string>;
  release(leaseId: string): Promise<void>;
  reset(leaseId: string): Promise<void>;
  provisionContainer(containerName: string): Promise<ISandboxLease>;
}
