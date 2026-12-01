import Fastify from 'fastify';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb, createPool } from './db.js';

async function startServer(): Promise<void> {
  // Dedicated maintenance process: never opens a database pool or registers application routes.
  if (process.env.MAINTENANCE_MODE === 'true') {
    const app = Fastify({ logger: true });
    app.addHook('onRequest', async (_req, reply) => {
      return reply.code(503).header('Retry-After', '300').header('Cache-Control', 'no-store')
        .send({ error: 'Service temporarily unavailable' });
    });
    app.setNotFoundHandler(async (_req, reply) => {
      return reply.code(503).header('Retry-After', '300').header('Cache-Control', 'no-store')
        .send({ error: 'Service temporarily unavailable' });
    });
    const port = Number(process.env.PORT || '3000');
    await app.listen({ port, host: '0.0.0.0' });
    process.once('SIGTERM', () => void app.close());
    process.once('SIGINT', () => void app.close());
    return;
  }
  const config = loadConfig();

  console.log(
    `[main] env=${config.env} db=${config.databaseUrl.replace(/:[^:@/]+@/, ':***@')} sessionTtlDays=${config.sessionTtlDays} cookieSameSite=${config.sessionCookieSameSite} cookieSecure=${config.sessionCookieSecure} cookiePartitioned=${config.sessionCookiePartitioned} sessionDiagnostics=${config.sessionDiagnostics}`,
  );
  const pool = createPool(config.databaseUrl);
  try {
    const db = createDb(pool);
    const app = await buildApp({ config, db, pool });
    await app.listen({ port: config.port, host: '0.0.0.0' });
    console.log(`[main] listening on http://0.0.0.0:${config.port}`);

    const shutdown = async (signal: string) => {
      console.log(`[main] ${signal} — shutting down`);
      try {
        await app.close();
        await pool.end();
      } catch (error) {
        console.error('[main] shutdown failed:', error);
        process.exitCode = 1;
      }
    };
    process.once('SIGTERM', () => void shutdown('SIGTERM'));
    process.once('SIGINT', () => void shutdown('SIGINT'));
  } catch (error) {
    await pool.end().catch(() => undefined);
    throw error;
  }
}

void startServer().catch((error: unknown) => {
  console.error('[main] Server startup failed:', error);
  process.exitCode = 1;
});
