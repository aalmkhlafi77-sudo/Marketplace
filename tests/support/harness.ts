import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/server/app.js';
import { loadConfig } from '../../src/server/config.js';
import { createDb, createPool } from '../../src/server/db.js';

export interface Harness {
  readonly app: FastifyInstance;
  reset: () => Promise<void>;
  restart: () => Promise<void>;
  close: () => Promise<void>;
}

// Child-first deletes preserve real InnoDB FK enforcement (no FOREIGN_KEY_CHECKS bypass).
const RESET_TABLES = [
  'review_reports', 'reviews', 'wishlist_items', 'faq_items', 'platform_policies', 'platform_visibility_settings',
  'subscription_payments', 'subscription_notification_logs', 'subscription_history', 'subscription_requests',
  'vendor_subscriptions', 'vendor_documents', 'vendor_commercial_profiles',
  'subscription_plans', 'vendor_registration_settings', 'subscription_notification_settings',
  'message_notifications', 'message_attachments', 'message_blocks', 'message_reports', 'message_entries',
  'message_participants', 'message_rate_limits', 'message_threads',
  'storefront_customization_state', 'storefront_customization_revisions', 'inquiry_events',
  'inbox_processed', 'order_items', 'reservations', 'payment_attempts',
  'postings', 'outbox_events', 'payment_operations', 'journals', 'accounts',
  'orders', 'product_images', 'product_attribute_values', 'variant_attribute_values', 'variants', 'products',
  'stores', 'sessions', 'idempotency_keys', 'platform_profile', 'audit_log',
  'users', 'category_attributes', 'catalog_attributes', 'categories', 'brands', 'measurement_units', 'cities',
] as const;

export async function createHarness(env: NodeJS.ProcessEnv = process.env): Promise<Harness> {
  const config = loadConfig(env);
  let pool = createPool(config.databaseUrl, 5);
  let db = createDb(pool);
  let app = await buildApp({ config, db, pool });
  return {
    get app() { return app; },
    async reset() {
      for (const table of RESET_TABLES) await db.execute(sql.raw(`DELETE FROM \`${table}\``));
      await db.execute(sql.raw('ALTER TABLE `audit_log` AUTO_INCREMENT = 1'));
    },
    async restart() {
      await app.close();
      await pool.end();
      pool = createPool(config.databaseUrl, 5);
      db = createDb(pool);
      app = await buildApp({ config, db, pool });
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
