import { buildApp } from '../src/server/app.js';
import { loadConfig } from '../src/server/config.js';
import { createDb, createPool } from '../src/server/db.js';

async function smoke(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl, 2);
  const app = await buildApp({ config, db: createDb(pool), pool });
  try {
    console.log('[compiled-server] checking MariaDB-backed health endpoint');
    const health = await app.inject({ method: 'GET', url: '/health' });
    if (health.statusCode !== 200 || health.json().status !== 'ok' || health.json().database !== 'ok') {
      throw new Error(`health check failed: ${health.statusCode} ${health.body}`);
    }
    console.log('[compiled-server] checking built SPA response');
    const home = await app.inject({ method: 'GET', url: '/' });
    if (home.statusCode !== 200 || !home.body.toLowerCase().includes('<!doctype html>')) {
      throw new Error(`SPA check failed: ${home.statusCode}`);
    }
    console.log('[compiled-server] MariaDB health and SPA checks passed');
  } finally {
    await app.close();
    await pool.end();
  }
}

try {
  await smoke();
} catch (error) {
  console.error(error);
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.log(`::error title=compiled-server-smoke::${message.replace(/[\r\n]/g, ' ')}`);
  process.exitCode = 1;
}
