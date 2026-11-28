#!/usr/bin/env node
/**
 * Dev/test PostgreSQL cluster manager — uses the real PostgreSQL binaries
 * bundled by `embedded-postgres` (npm) because apt is blocked in this
 * environment (see ADR-001 / GAPS G-01). Same engine as the design gate.
 *
 * Usage:
 *   node scripts/pg.mjs up      # initialise if needed, start, create DBs, stay alive
 *   node scripts/pg.mjs once    # start, create DBs, then stop on exit (tests/tools)
 */
import EmbeddedPostgres from 'embedded-postgres';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const databaseDir = process.env.PG_DATA_DIR ?? path.join(root, '.pgdata');
const port = Number(process.env.PG_PORT ?? 54329);
const user = process.env.PG_USER ?? 'marketplace';
const password = process.env.PG_PASSWORD ?? 'marketplace';
const databases = ['marketplace_dev', 'marketplace_test'];
const cmd = process.argv[2] ?? 'up';

const pg = new EmbeddedPostgres({
  databaseDir,
  port,
  user,
  password,
  persistent: true,
  autoRehydrateSymlinks: true,
  initdbFlags: ['--encoding=UTF8', '--no-locale'],
  onLog: (m) => console.log(`[pg] ${m}`),
  onError: (m) => console.error(`[pg] ${m}`),
});

const initialised = fs.existsSync(path.join(databaseDir, 'PG_VERSION'));
if (!initialised) {
  console.log(`[pg] initialising cluster at ${databaseDir} (port ${port})`);
  await pg.initialise();
}
await pg.start();
console.log(`[pg] cluster running on 127.0.0.1:${port}`);

for (const db of databases) {
  try {
    await pg.createDatabase(db);
    console.log(`[pg] created database ${db}`);
  } catch (err) {
    if (!String(err).includes('already exists')) throw err;
    console.log(`[pg] database ${db} already exists`);
  }
}

if (cmd === 'once') {
  await pg.stop();
  console.log('[pg] stopped');
  process.exit(0);
}

// Stay alive so the cluster (child process + exit hooks) lives with this service.
console.log('[pg] ready — send SIGTERM to stop');
const shutdown = async () => {
  try {
    await pg.stop();
  } finally {
    process.exit(0);
  }
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
await new Promise(() => {});
