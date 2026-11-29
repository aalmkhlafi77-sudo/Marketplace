import type { AddressInfo } from 'node:net';
import { buildApp } from '../src/server/app.js';
import { loadConfig } from '../src/server/config.js';
import { createDb, createPool } from '../src/server/db.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl, 2);
const app = await buildApp({ config, db: createDb(pool), pool });
let listening = false;
try {
  await app.listen({ port: 0, host: '0.0.0.0' });
  listening = true;
  const address = app.server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${address.port}`;
  const healthResponse = await fetch(`${origin}/health`, { signal: AbortSignal.timeout(5_000) });
  const health = await healthResponse.json() as { status?: string; database?: string };
  if (!healthResponse.ok || health.status !== 'ok' || health.database !== 'ok') {
    throw new Error(`compiled server health check failed: ${healthResponse.status}`);
  }
  const homeResponse = await fetch(`${origin}/`, { signal: AbortSignal.timeout(5_000) });
  if (!homeResponse.ok || !(await homeResponse.text()).includes('<!doctype html>')) {
    throw new Error(`compiled server SPA check failed: ${homeResponse.status}`);
  }
  console.log(`[compiled-server] host=0.0.0.0 port=${address.port}; MariaDB health and SPA checks passed`);
} finally {
  if (listening) await app.close();
  await pool.end();
}
