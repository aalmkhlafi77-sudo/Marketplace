import { createPool, runMigrations } from '../../src/server/db.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Integration tests are deliberately wired only to a disposable test database. */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const url = process.env.MYSQL_DATABASE_URL;
  if (!url) throw new Error('MYSQL_DATABASE_URL is required; integration tests never fall back to a development or production database');
  const parsed = new URL(url);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!/(^|[_-])test($|[_-])/i.test(database)) {
    throw new Error(`refusing integration tests against non-test database name: ${database}`);
  }
  process.env.NODE_ENV = 'test';

  const pool = createPool(url, 1);
  let ready = false;
  try {
    for (let attempt = 1; attempt <= 60; attempt++) {
      try {
        await pool.query('SELECT 1');
        ready = true;
        break;
      } catch (error) {
        if (attempt === 60) throw error;
        await sleep(500);
      }
    }
    if (!ready) throw new Error('MariaDB test service did not become ready');
  } finally {
    await pool.end();
  }

  await runMigrations(url);
  console.log(`[test-mysql] MariaDB test database ready (${database})`);
  return async () => {};
}
