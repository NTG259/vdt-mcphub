#!/usr/bin/env node
import 'reflect-metadata';
import dotenv from 'dotenv';
dotenv.config();
import { initializeDatabase, closeDatabase } from '../db/connection.js';
import { DatabaseDaoFactory } from '../dao/DatabaseDaoFactory.js';
import { reconcileSandboxLeases } from '../services/sandbox/sandboxReconcile.js';

async function main() {
  console.log('MCPHub Sandbox Reconcile Tool');
  console.log('==============================\n');
  console.log('Connecting to database...');
  await initializeDatabase();

  const dao = DatabaseDaoFactory.getInstance().getSandboxLeaseDao();

  console.log('Querying real containers from LXD...');
  const result = await reconcileSandboxLeases(dao);

  console.log(`\nAdded ${result.added.length} lease(s):`);
  result.added.forEach((name) => console.log(`  + ${name}`));

  console.log(`\nAlready tracked (${result.alreadyTracked.length}):`);
  result.alreadyTracked.forEach((name) => console.log(`  = ${name}`));

  if (result.skippedNotReady.length > 0) {
    console.log(`\nSkipped, not ready to lease (${result.skippedNotReady.length}):`);
    result.skippedNotReady.forEach((name) =>
      console.log(`  ! ${name} (not Running, or missing '${process.env.LXD_BASE_SNAPSHOT ?? 'clean'}' snapshot)`),
    );
  }

  await closeDatabase();
  console.log('\nDone.');
}

main().catch((err) => {
  console.error('\nReconcile failed:', err);
  process.exit(1);
});
