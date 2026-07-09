// Maps a sandbox lease to the local SSH tunnel port that reaches its
// container. The tunnels themselves are opened separately
// (scripts/sandbox-ssh-tunnels.sh) because the router in front of the LXD host
// only forwards one port — this module only tells the agent's prompt which
// local port to use for a given leased container, so skills that need to SSH
// into "their" sandbox know where to connect.
//
// The container<->port mapping used to be a hand-maintained env var
// (SANDBOX_SSH_TUNNEL_PORTS) that had to be kept in sync by hand with however
// scripts/setup-lxd-sandbox.sh happened to name containers — the two drifted
// (mcphub-sbx-001 vs mcphub-sandbox-01), so a lease's port could silently
// resolve to nothing, or worse, the tunnel script and the backend could each
// believe a different container owned a given port. The port is now assigned
// once at provisioning time (see nextSshTunnelPort) and persisted directly on
// the sandbox_leases row, so both the tunnel script (via `pnpm
// sandbox:list-ssh-tunnels`) and the backend read the exact same value out of
// the same table — there is nothing left to keep in sync by hand.
export interface SandboxSshTarget {
  host: string;
  port: number;
  username: string;
  password: string;
}

const SSH_TUNNEL_PORT_BASE = () => Number(process.env.SANDBOX_SSH_TUNNEL_PORT_BASE ?? 2201);

// Smallest unused port at/after the configured base — deterministic given the
// same set of already-assigned ports, so provisioning a new container never
// collides with an existing lease's tunnel.
export function nextSshTunnelPort(usedPorts: number[]): number {
  const base = SSH_TUNNEL_PORT_BASE();
  const used = new Set(usedPorts);
  let port = base;
  while (used.has(port)) port += 1;
  return port;
}

export function getSandboxSshTarget(
  lease: { sshTunnelPort?: number },
): SandboxSshTarget | undefined {
  const password = process.env.SANDBOX_SSH_TUNNEL_PASSWORD;
  if (!password || !lease.sshTunnelPort) return undefined;

  return {
    host: process.env.SANDBOX_SSH_TUNNEL_HOST ?? '127.0.0.1',
    port: lease.sshTunnelPort,
    username: process.env.SANDBOX_SSH_TUNNEL_USER ?? 'tester',
    password,
  };
}
