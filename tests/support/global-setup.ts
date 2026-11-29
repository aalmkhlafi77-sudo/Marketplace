import fs from 'node:fs';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { runMigrations } from '../../src/server/db.js';

/**
 * Boots a dedicated PostgreSQL test cluster (port 54330, data in .pgdata-test),
 * runs migrations once, and exposes DATABASE_URL to all test workers.
 * Teardown stops the cluster after the whole run.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const dir = path.resolve('.pgdata-test');
  const port = Number(process.env.TEST_PG_PORT ?? 54330);
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    port,
    user: 'marketplace',
    password: 'marketplace',
    persistent: true,
    autoRehydrateSymlinks: true,
    initdbFlags: ['--encoding=UTF8', '--no-locale'],
    onLog: () => {},
    onError: (m) => console.error('[test-pg]', m),
  });

  const initialised = fs.existsSync(path.join(dir, 'PG_VERSION'));
  if (!initialised) await pg.initialise();
  await pg.start();
  try {
    await pg.createDatabase('marketplace_test');
  } catch (err) {
    if (!String(err).includes('already exists')) throw err;
  }

  const url = `postgres://marketplace:marketplace@127.0.0.1:${port}/marketplace_test`;
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = 'test';
  await runMigrations(url);
  console.log(`[test-pg] ready at ${url}`);

  return async () => {
    await pg.stop();
  };
}
