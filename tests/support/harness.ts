import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/server/app.js';
import { loadConfig } from '../../src/server/config.js';
import { createDb, createPool } from '../../src/server/db.js';

export interface Harness {
  app: FastifyInstance;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

export async function createHarness(env: NodeJS.ProcessEnv = process.env): Promise<Harness> {
  const config = loadConfig(env);
  const pool = createPool(config.databaseUrl, 5);
  const db = createDb(pool);
  const app = await buildApp({ config, db, pool });
  return {
    app,
    async reset() {
      await db.execute(
        sql`TRUNCATE TABLE users, sessions, platform_profile, audit_log, idempotency_keys, stores, cities, categories, brands, measurement_units, catalog_attributes, products, variants, product_attribute_values, product_images, accounts, journals, payment_attempts, payment_operations, outbox_events, inbox_processed, orders, order_items, reservations RESTART IDENTITY CASCADE`,
      );
    },
    async close() {
      await app.close();
      await pool.end();
    },
  };
}

export function cookieHeader(res: {
  cookies: Array<{ name: string; value: string }>;
}): string {
  return res.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}
