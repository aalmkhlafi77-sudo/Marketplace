import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb, createPool, runMigrations } from './db.js';

const config = loadConfig();

console.log(
  `[main] env=${config.env} db=${config.databaseUrl.replace(/:[^:@/]+@/, ':***@')} sessionTtlDays=${config.sessionTtlDays} cookieSameSite=${config.sessionCookieSameSite} cookieSecure=${config.sessionCookieSecure} cookiePartitioned=${config.sessionCookiePartitioned} sessionDiagnostics=${config.sessionDiagnostics}`,
);
await runMigrations(config.databaseUrl);
console.log('[main] migrations applied');

const pool = createPool(config.databaseUrl);
const db = createDb(pool);
const app = await buildApp({ config, db, pool });

await app.listen({ port: config.port, host: '0.0.0.0' });
console.log(`[main] listening on http://0.0.0.0:${config.port}`);

const shutdown = async (signal: string) => {
  console.log(`[main] ${signal} — shutting down`);
  try {
    await app.close();
    await pool.end();
  } finally {
    process.exit(0);
  }
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
