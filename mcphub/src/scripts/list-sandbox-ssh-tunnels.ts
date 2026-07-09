#!/usr/bin/env node
// Prints "<containerName>:<sshTunnelPort>" — one per line, stdout only — for
// every lxd sandbox lease, straight from the sandbox_leases table. Consumed by
// scripts/sandbox-ssh-tunnels.sh so the tunnel script never has to hardcode
// container names (which previously drifted from whatever
// scripts/setup-lxd-sandbox.sh actually created them as).
//
// Leases created before the sshTunnelPort column existed get one assigned and
// persisted here on first run, so no manual backfill/migration step is needed.
import 'reflect-metadata';
import dotenv from 'dotenv';
dotenv.config();
import { initializeDatabase, closeDatabase } from '../db/connection.js';
import { DatabaseDaoFactory } from '../dao/DatabaseDaoFactory.js';
import { nextSshTunnelPort } from '../services/sandbox/sandboxSshTunnel.js';

async function main() {
  await initializeDatabase();
  const dao = DatabaseDaoFactory.getInstance().getSandboxLeaseDao();

  const leases = await dao.findAll();
  const usedPorts = leases
    .map((l) => l.sshTunnelPort)
    .filter((p): p is number => typeof p === 'number');

  const lines: string[] = [];
  for (const lease of leases) {
    if (lease.provider !== 'lxd') continue;

    let port = lease.sshTunnelPort;
    if (typeof port !== 'number') {
      port = nextSshTunnelPort(usedPorts);
      usedPorts.push(port);
      await dao.update(lease.id, { sshTunnelPort: port });
      console.error(`Assigned new ssh_tunnel_port ${port} to lease '${lease.containerName}' (had none)`);
    }
    lines.push(`${lease.containerName}:${port}`);
  }

  await closeDatabase();
  console.log(lines.join('\n'));
}

main().catch((err) => {
  console.error('Failed to list sandbox SSH tunnels:', err);
  process.exit(1);
});
