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

// Child-first deletes preserve real InnoDB FK enforcement (no FOREIGN_KEY_CHECKS bypass).
const RESET_TABLES = [
  'storefront_customization_state', 'storefront_customization_revisions',
  'inbox_processed', 'order_items', 'reservations', 'payment_attempts',
  'postings', 'outbox_events', 'payment_operations', 'journals', 'accounts',
  'orders', 'product_images', 'product_attribute_values', 'variant_attribute_values', 'variants', 'products',
  'stores', 'sessions', 'idempotency_keys', 'platform_profile', 'audit_log',
  'users', 'category_attributes', 'catalog_attributes', 'categories', 'brands', 'measurement_units', 'cities',
] as const;

export async function createHarness(env: NodeJS.ProcessEnv = process.env): Promise<Harness> {
  const config = loadConfig(env);
  const pool = createPool(config.databaseUrl, 5);
  const db = createDb(pool);
  const app = await buildApp({ config, db, pool });
  return {
    app,
    async reset() {
      for (const table of RESET_TABLES) await db.execute(sql.raw(`DELETE FROM \`${table}\``));
      await db.execute(sql.raw('ALTER TABLE `audit_log` AUTO_INCREMENT = 1'));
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
