import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb, createPool, withNamedLock } from './db.js';
import { startSubscriptionScheduler } from '../modules/subscriptions/scheduler.js';

async function startServer(): Promise<void> {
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

    const subscriptionScheduler = startSubscriptionScheduler({
      db,
      acquireLock: (name, timeoutSeconds, run) => withNamedLock(pool, name, timeoutSeconds, run),
      logger: app.log,
    });

    const shutdown = async (signal: string) => {
      console.log(`[main] ${signal} — shutting down`);
      try {
        await subscriptionScheduler.stop();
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
