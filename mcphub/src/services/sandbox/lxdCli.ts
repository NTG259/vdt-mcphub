import { spawn } from 'node:child_process';

// Đọc trực tiếp qua getter thay vì const module-level: nếu file này được
// import trước khi dotenv.config() chạy (ví dụ trong script CLI đứng một
// mình), các giá trị vẫn phải phản ánh đúng .env tại thời điểm gọi, không
// bị "đóng băng" theo giá trị env lúc module được load.
export const LXD_PROJECT = () => process.env.LXD_PROJECT ?? 'mcphub-sandbox';
export const LXD_BASE_INSTANCE = () => process.env.LXD_BASE_INSTANCE ?? 'mcphub-base';
export const LXD_BASE_SNAPSHOT = () => process.env.LXD_BASE_SNAPSHOT ?? 'clean';

// Khi LXD_SSH_HOST có giá trị: gọi lệnh qua SSH
// Khi không có: gọi lxc trực tiếp (backend và LXD cùng máy Linux)
export function buildCommand(lxcArgs: string[]): { cmd: string; args: string[] } {
  const sshHost = process.env.LXD_SSH_HOST ?? '';
  const lxcCmd = ['lxc', '--project', LXD_PROJECT(), ...lxcArgs];

  if (sshHost) {
    const sshUser = process.env.LXD_SSH_USER ?? 'ubuntu';
    const sshKeyPath = process.env.LXD_SSH_KEY_PATH ?? '';
    const sshPort = process.env.LXD_SSH_PORT ?? '22';
    const sshArgs: string[] = ['-o', 'StrictHostKeyChecking=no', '-o', 'BatchMode=yes', '-p', sshPort];
    if (sshKeyPath) sshArgs.push('-i', sshKeyPath);
    sshArgs.push(`${sshUser}@${sshHost}`);
    sshArgs.push(...lxcCmd);
    return { cmd: 'ssh', args: sshArgs };
  }

  return { cmd: lxcCmd[0], args: lxcCmd.slice(1) };
}

export function lxc(...args: string[]): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const { cmd, args: cmdArgs } = buildCommand(args);
    // stdin: 'ignore' — nếu để mặc định (pipe), Node giữ stdin mở vô thời hạn vì
    // không ai ghi/đóng nó, khiến ssh chờ mãi để đóng channel dù lệnh lxc ở xa
    // đã chạy xong từ lâu (đã tái hiện: lxc snapshot treo hàng chục phút dù
    // chạy tay cùng lệnh chỉ mất ~14s).
    const proc = spawn(cmd, cmdArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
    proc.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    proc.on('error', (err) => resolve({ stdout, stderr: String(err), code: 1 }));
    proc.on('close', (code) => resolve({ stdout, stderr, code: code ?? 1 }));
  });
}

export interface LxdInstanceSnapshot {
  name: string;
}

export interface LxdInstance {
  name: string;
  status: string;
  snapshots?: LxdInstanceSnapshot[] | null;
}

// Trạng thái container thật trên LXD (ground truth), dùng để đối chiếu với
// bảng sandbox_leases — không đọc/ghi qua DAO, chỉ hỏi thẳng LXD.
export async function listInstances(): Promise<LxdInstance[]> {
  const result = await lxc('list', '--format', 'json');
  if (result.code !== 0) {
    throw new Error(`lxc list failed: ${result.stderr || `exited with code ${result.code}`}`);
  }
  return JSON.parse(result.stdout) as LxdInstance[];
}
