#!/usr/bin/env node
import 'reflect-metadata';
import dotenv from 'dotenv';
dotenv.config();
import { initializeDatabase, closeDatabase } from '../db/connection.js';
import { DatabaseDaoFactory } from '../dao/DatabaseDaoFactory.js';
import { LxdSandboxProvider } from '../services/sandbox/LxdSandboxProvider.js';

async function main() {
  const containerName = process.argv[2];
  if (!containerName) {
    console.error('Usage: pnpm sandbox:provision <container-name>');
    process.exit(1);
  }

  console.log('MCPHub Sandbox Provision Tool');
  console.log('===============================\n');
  console.log('Connecting to database...');
  await initializeDatabase();

  const dao = DatabaseDaoFactory.getInstance().getSandboxLeaseDao();
  const provider = new LxdSandboxProvider(dao);

  console.log(`Provisioning container '${containerName}' from base image...`);
  const lease = await provider.provisionContainer(containerName);
  console.log(`\nCreated lease ${lease.id} for '${lease.containerName}', status: ${lease.status}`);

  await closeDatabase();
  console.log('\nDone.');
}

main().catch((err) => {
  console.error('\nProvision failed:', err);
  process.exit(1);
});
