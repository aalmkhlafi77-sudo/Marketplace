import { randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2';
import { createMySqlPool } from '../src/server/mysql-db.js';

const databaseUrl = process.env.MYSQL_DATABASE_URL;
if (!databaseUrl) throw new Error('MYSQL_DATABASE_URL must be explicitly set for the schema smoke check');
const checkUrl = databaseUrl;

async function main() {
  const pool = createMySqlPool(checkUrl, 1);
  try {
    const [serverResult] = await pool.query(
      'SELECT VERSION() AS version, @@character_set_database AS charset, @@collation_database AS collation, @@session.time_zone AS timezone',
    );
    const server = (serverResult as RowDataPacket[])[0] as { version: string; charset: string; collation: string; timezone: string } | undefined;
    if (!server || !server.charset.toLowerCase().startsWith('utf8mb4')) {
      throw new Error(`expected utf8mb4 database charset; got ${server?.charset ?? 'missing'}`);
    }
    const expectedVersion = process.env.EXPECTED_MARIADB_VERSION;
    if (!server.version.toLowerCase().includes('mariadb')) {
      throw new Error(`expected MariaDB; got ${server.version}`);
    }
    if (expectedVersion && !server.version.startsWith(`${expectedVersion}.`)) {
      throw new Error(`expected MariaDB ${expectedVersion}; got ${server.version}`);
    }
    if (server.timezone !== '+00:00') throw new Error(`expected UTC session; got ${server.timezone}`);

    const [tableResult] = await pool.query(
      `SELECT table_name, engine, table_collation FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_name <> '__drizzle_migrations'`,
    );
    const tableRows = tableResult as RowDataPacket[] as Array<{ table_name: string; engine: string | null; table_collation: string | null }>;
    if (tableRows.length !== 54) throw new Error(`expected 54 application tables including customization, catalog attributes, inquiry events, M07 messaging, M08 subscriptions/payments/documents, and R01-R08 enhancements, found ${tableRows.length}`);
    const nonInnoDb = tableRows.filter((row) => row.engine?.toLowerCase() !== 'innodb');
    if (nonInnoDb.length) throw new Error(`non-InnoDB tables: ${nonInnoDb.map((row) => row.table_name).join(', ')}`);
    if (tableRows.some((row) => !row.table_collation?.toLowerCase().startsWith('utf8mb4_'))) {
      throw new Error('one or more application tables do not use an utf8mb4 collation');
    }
    const requiredNewTables = [
      'subscription_plans',
      'vendor_subscriptions',
      'subscription_requests',
      'subscription_history',
      'subscription_payments',
      'vendor_registration_settings',
      'vendor_commercial_profiles',
      'vendor_documents',
      'subscription_notification_settings',
      'subscription_notification_logs',
      'reviews',
      'review_reports',
      'wishlist_items',
      'platform_policies',
      'faq_items',
      'platform_visibility_settings',
    ];
    for (const tableName of requiredNewTables) {
      const found = tableRows.find((r) => r.table_name === tableName);
      if (!found) throw new Error(`missing required table ${tableName}`);
      if (found.table_collation?.toLowerCase() !== 'utf8mb4_unicode_ci') {
        throw new Error(`table ${tableName} must use utf8mb4_unicode_ci; got ${found.table_collation}`);
      }
    }

    const [fkResult] = await pool.query(
      'SELECT COUNT(*) AS n FROM information_schema.referential_constraints WHERE constraint_schema = DATABASE()',
    );
    const fkCount = Number((fkResult as RowDataPacket[])[0]?.n ?? 0);
    if (fkCount !== 99) throw new Error(`expected 99 foreign keys; found ${fkCount}`);
    const [checkResult] = await pool.query(
      'SELECT COUNT(*) AS n FROM information_schema.check_constraints WHERE constraint_schema = DATABASE()',
    );
    const checkCount = Number((checkResult as RowDataPacket[])[0]?.n ?? 0);
    if (checkCount !== 110) throw new Error(`expected 110 CHECK constraints; found ${checkCount}`);
    const [indexes] = await pool.query<RowDataPacket[]>(`SELECT COUNT(DISTINCT TABLE_NAME, INDEX_NAME) AS n
      FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> '__drizzle_migrations'`);
    console.log(`[mariadb:schema] ${indexes[0]?.n} application indexes (including keys)`);

    const categoryId = randomUUID();
    const categorySlug = `db-smoke-${categoryId.slice(0, 8)}`;
    const arabicName = 'سجاد تركي Turkish halı';
    await pool.execute('INSERT INTO categories (id, name, slug) VALUES (?, ?, ?)', [categoryId, arabicName, categorySlug]);
    const [categoryResult] = await pool.execute('SELECT name FROM categories WHERE id = ?', [categoryId]);
    const category = (categoryResult as RowDataPacket[])[0] as { name: string } | undefined;
    if (category?.name !== arabicName) throw new Error('Arabic/English UTF-8 round-trip failed');
    await pool.execute('DELETE FROM categories WHERE id = ?', [categoryId]);

    const invalidAccountId = randomUUID();
    let checkRejected = false;
    try {
      await pool.execute('INSERT INTO accounts (id, code, kind, label, currency) VALUES (?, ?, ?, ?, ?)', [invalidAccountId, `invalid-${invalidAccountId.slice(0, 8)}`, 'not-a-kind', 'invalid probe', 'SAR']);
    } catch {
      checkRejected = true;
    }
    if (!checkRejected) {
      await pool.execute('DELETE FROM accounts WHERE id = ?', [invalidAccountId]);
      throw new Error('database accepted an invalid account kind; CHECK enforcement is required');
    }

    const intentId = randomUUID();
    const activeId = randomUUID();
    const duplicateId = randomUUID();
    const failedId = randomUUID();
    const insertOperation = (id: string, status: string) => pool.execute(
      'INSERT INTO payment_operations (id, intent_type, intent_id, method, status, amount_minor, currency) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, 'migration-smoke', intentId, 'test', status, 0, 'SAR'],
    );
    await insertOperation(activeId, 'pending');
    let activeDuplicateRejected = false;
    try { await insertOperation(duplicateId, 'pending'); } catch { activeDuplicateRejected = true; }
    if (!activeDuplicateRejected) {
      await pool.execute('DELETE FROM payment_operations WHERE intent_id = ?', [intentId]);
      throw new Error('generated active-operation unique guard allowed a concurrent duplicate');
    }
    await insertOperation(failedId, 'failed');
    await pool.execute('DELETE FROM payment_operations WHERE intent_id = ?', [intentId]);

    const evidence = `[mariadb:schema] ${server.version}; charset=${server.charset}; collation=${server.collation}; timezone=${server.timezone}; ${tableRows.length} InnoDB/utf8mb4 tables; ${fkCount} foreign keys; ${checkCount} checks; Arabic round-trip, enforced CHECK, and active-operation uniqueness passed.`;
    console.log(evidence);
    if (process.env.GITHUB_STEP_SUMMARY) {
      const { appendFile } = await import('node:fs/promises');
      await appendFile(process.env.GITHUB_STEP_SUMMARY, `## MariaDB DB02 schema smoke\n\n${evidence}\n\nMigration applied twice on a fresh isolated service database.\n`);
    }
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  console.error('[mariadb:schema] verification failed', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
});
