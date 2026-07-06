// Maps a sandbox container name to the local SSH tunnel port that reaches it.
// The tunnels themselves are opened separately (scripts/sandbox-ssh-tunnels.sh)
// because the router in front of the LXD host only forwards one port — this
// module only tells the agent's prompt which local port to use for a given
// leased container, so skills that need to SSH into "their" sandbox know
// where to connect.
export interface SandboxSshTarget {
  host: string;
  port: number;
  username: string;
  password: string;
}

function parsePortMap(raw: string): Record<string, number> {
  const map: Record<string, number> = {};
  for (const entry of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
    const [name, portStr] = entry.split(':').map((s) => s.trim());
    const port = Number(portStr);
    if (name && Number.isFinite(port)) {
      map[name] = port;
    }
  }
  return map;
}

export function getSandboxSshTarget(containerName: string): SandboxSshTarget | undefined {
  const portsRaw = process.env.SANDBOX_SSH_TUNNEL_PORTS;
  const password = process.env.SANDBOX_SSH_TUNNEL_PASSWORD;
  if (!portsRaw || !password) return undefined;

  const port = parsePortMap(portsRaw)[containerName];
  if (!port) return undefined;

  return {
    host: process.env.SANDBOX_SSH_TUNNEL_HOST ?? '127.0.0.1',
    port,
    username: process.env.SANDBOX_SSH_TUNNEL_USER ?? 'tester',
    password,
  };
}
