import { buildApp } from '../src/server/app.js';
import { loadConfig } from '../src/server/config.js';
import { createDb, createPool } from '../src/server/db.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl, 2);
const app = await buildApp({ config, db: createDb(pool), pool });
try {
  const health = await app.inject({ method: 'GET', url: '/health' });
  if (health.statusCode !== 200 || health.json().status !== 'ok' || health.json().database !== 'ok') {
    throw new Error(`compiled server health check failed: ${health.statusCode} ${health.body}`);
  }
  const home = await app.inject({ method: 'GET', url: '/' });
  if (home.statusCode !== 200 || !home.body.toLowerCase().includes('<!doctype html>')) {
    throw new Error(`compiled server SPA check failed: ${home.statusCode}`);
  }
  console.log('[compiled-server] MariaDB health and SPA checks passed');
} finally {
  await app.close();
  await pool.end();
}
