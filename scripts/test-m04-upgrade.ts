import { mkdtemp, mkdir, readFile, rm, writeFile, copyFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { createPool, runMigrations } from '../src/server/db.js';

const databaseUrl = process.env.MYSQL_DATABASE_URL;
if (!databaseUrl) throw new Error('MYSQL_DATABASE_URL must be explicitly set for M04 migration-upgrade acceptance');
const migrationUrl: string = databaseUrl;
const target = new URL(migrationUrl);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) || !/^\/[a-z0-9_]+_test$/.test(target.pathname)) {
  throw new Error('migration-upgrade acceptance requires a local database with a _test suffix');
}
let currentStage = 'initialize migration-upgrade acceptance';

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

async function fingerprint(pool: ReturnType<typeof createPool>, tables: string[]) {
  const snapshot: Record<string, { rows: number; sha256: string }> = {};
  for (const table of tables) {
    if (!/^[a-z0-9_]+$/.test(table)) throw new Error(`unexpected table name: ${table}`);
    const [rows] = await pool.query<RowDataPacket[]>(`SELECT * FROM \`${table}\``);
    snapshot[table] = { rows: rows.length, sha256: sha256(rows.map(row => JSON.stringify(row)).sort().join('\n')) };
  }
  return snapshot;
}

async function main() {
  const root = path.resolve('drizzle/mysql');
  const legacyFolder = await mkdtemp(path.join(os.tmpdir(), 'marketplace-m04-legacy-'));
  const legacyMeta = path.join(legacyFolder, 'meta');
  await mkdir(legacyMeta, { recursive: true });
  try {
    const journalPath = path.join(root, 'meta/_journal.json');
    const journal = JSON.parse(await readFile(journalPath, 'utf8')) as { entries: Array<{ tag: string }> };
    const legacyEntries = journal.entries.filter((entry) => Number(entry.tag.slice(0, 4)) <= 3);
    if (legacyEntries.length !== 4) throw new Error(`expected legacy migrations 0000–0003; found ${legacyEntries.length}`);
    for (const entry of legacyEntries) await copyFile(path.join(root, `${entry.tag}.sql`), path.join(legacyFolder, `${entry.tag}.sql`));
    await writeFile(path.join(legacyMeta, '_journal.json'), JSON.stringify({ ...journal, entries: legacyEntries }, null, 2));

    // Build the prior released schema, seed a real row, then apply current forward migrations against it.
    currentStage = 'apply legacy migrations 0000–0003';
    await runMigrations(migrationUrl, legacyFolder);
    currentStage = 'seed existing category data';
    const pool = createPool(migrationUrl, 1);
    const id = randomUUID();
    const slug = `m04-upgrade-${id.slice(0, 8)}`;
    try {
      await pool.execute('INSERT INTO categories (id, name, slug, position) VALUES (?, ?, ?, ?)', [id, 'بيانات قائمة قبل ترقية M04', slug, 17]);
    } finally {
      await pool.end();
    }

    currentStage = 'apply migrations 0004–0007 to legacy data';
    const priorEntries = journal.entries.filter((entry) => Number(entry.tag.slice(0, 4)) <= 7);
    assert.equal(priorEntries.length, 8);
    for (const entry of priorEntries.slice(4)) await copyFile(path.join(root, `${entry.tag}.sql`), path.join(legacyFolder, `${entry.tag}.sql`));
    await writeFile(path.join(legacyMeta, '_journal.json'), JSON.stringify({ ...journal, entries: priorEntries }, null, 2));
    await runMigrations(migrationUrl, legacyFolder);

    currentStage = 'seed and fingerprint release 0007 data';
    const priorPool = createPool(migrationUrl, 1);
    const vendor = randomUUID();
    const store = randomUUID();
    const city = randomUUID();
    const product = randomUUID();
    const variant = randomUUID();
    const image = randomUUID();
    const mediaPath = path.join(legacyFolder, 'upgrade-product.png');
    await copyFile(path.resolve('tests/support/browser-pixel.png'), mediaPath);
    const bytes = await readFile(mediaPath);
    const photoSha = sha256(bytes);
    let priorSnapshot: Awaited<ReturnType<typeof fingerprint>>;
    let priorLedger: RowDataPacket[];
    try {
      const [ledger] = await priorPool.query<RowDataPacket[]>('SELECT * FROM __drizzle_migrations ORDER BY id');
      assert.equal(ledger.length, 8);
      priorLedger = ledger;
      await priorPool.execute("INSERT INTO users (id,email,password_hash,role,display_name) VALUES (?,?,'disabled-fixture','vendor','بائع قائم')", [vendor, `${vendor}@fixture.test`]);
      await priorPool.execute("INSERT INTO cities (id,slug,name) VALUES (?,?,'مدينة قائمة')", [city, `city-${city}`]);
      await priorPool.execute("INSERT INTO stores (id,owner_user_id,name,slug,status,city_id,contact_channels) VALUES (?,?,'متجر قائم',?,'approved',?,'{}')", [store, vendor, `store-${store}`, city]);
      await priorPool.execute("INSERT INTO products (id,store_id,title,slug,editorial_status,category_id,city_id) VALUES (?,?,'منتج قائم',?,'published',?,?)", [product, store, `product-${product}`, id, city]);
      await priorPool.execute("INSERT INTO variants (id,product_id,sku,price_minor,stock_on_hand,stock_reserved) VALUES (?,?,'M08-UPGRADE',15900,4,0)", [variant, product]);
      await priorPool.execute("INSERT INTO product_images (id,product_id,path,mime_type,byte_size,sha256) VALUES (?,?,'uploads/products/upgrade-product.png','image/png',?,?)", [image, product, bytes.length, photoSha]);
      const [tables] = await priorPool.query<RowDataPacket[]>("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_name <> '__drizzle_migrations' ORDER BY table_name");
      assert.equal(tables.length, 38);
      priorSnapshot = await fingerprint(priorPool, tables.map(row => String(row.name)));
    } finally {
      await priorPool.end();
    }

    currentStage = 'apply and re-run migration 0008';
    await runMigrations(migrationUrl, root);
    await runMigrations(migrationUrl, root);
    currentStage = 'verify preserved legacy row and migrated schema';
    const verifyPool = createPool(migrationUrl, 1);
    try {
      const afterSnapshot = await fingerprint(verifyPool, Object.keys(priorSnapshot));
      assert.deepEqual(afterSnapshot, priorSnapshot);
      const [ledger] = await verifyPool.query<RowDataPacket[]>('SELECT * FROM __drizzle_migrations ORDER BY id');
      assert.equal(ledger.length, 9);
      assert.deepEqual(ledger.slice(0, 8), priorLedger);
      const [linked] = await verifyPool.execute<RowDataPacket[]>(`
        SELECT i.sha256 FROM product_images i JOIN products p ON p.id = i.product_id
        JOIN stores s ON s.id = p.store_id JOIN users u ON u.id = s.owner_user_id
        JOIN cities c ON c.id = s.city_id JOIN variants v ON v.product_id = p.id
        WHERE i.id = ? AND v.id = ? AND p.editorial_status = 'published' AND s.status = 'approved'`, [image, variant]);
      assert.equal(linked.length, 1);
      assert.equal(linked[0]?.sha256, sha256(await readFile(mediaPath)));
      const [policies] = await verifyPool.query<RowDataPacket[]>('SELECT id FROM vendor_registration_settings');
      assert.equal(policies.length, 0, 'migration must leave default business policies untouched');
      const [rows] = await verifyPool.execute('SELECT name, slug, position FROM categories WHERE id = ?', [id]);
      const retained = (rows as Array<{ name: string; slug: string; position: number }>)[0];
      if (!retained || retained.name !== 'بيانات قائمة قبل ترقية M04' || retained.slug !== slug || Number(retained.position) !== 17) {
        throw new Error('forward migrations did not preserve the pre-existing category row');
      }
      const [columns] = await verifyPool.query("SHOW COLUMNS FROM stores LIKE 'logo_path'");
      if ((columns as unknown[]).length !== 1) throw new Error('store media column missing after M04 migration');
      const [events] = await verifyPool.query("SHOW TABLES LIKE 'inquiry_events'");
      if ((events as unknown[]).length !== 1) throw new Error('inquiry_events table missing after M04 migration');
      const messagingTables = ['message_threads', 'message_participants', 'message_entries', 'message_attachments', 'message_notifications', 'message_reports', 'message_blocks', 'message_rate_limits'];
      for (const table of messagingTables) {
        const [found] = await verifyPool.execute('SELECT engine, table_collation FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', [table]);
        const migratedTable = (found as Array<{ engine: string; table_collation: string }>)[0];
        if (!migratedTable) throw new Error(`${table} table missing after M07 migration`);
        if (migratedTable.engine?.toLowerCase() !== 'innodb' || !migratedTable.table_collation?.toLowerCase().startsWith('utf8mb4_')) {
          throw new Error(`${table} must use InnoDB and utf8mb4; got ${migratedTable.engine}/${migratedTable.table_collation}`);
        }
      }
      const m08Tables = [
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
      ];
      for (const table of m08Tables) {
        const [found] = await verifyPool.execute('SELECT engine, table_collation FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', [table]);
        const migratedTable = (found as Array<{ engine: string; table_collation: string }>)[0];
        if (!migratedTable) throw new Error(`${table} table missing after M08 migration`);
        if (migratedTable.engine?.toLowerCase() !== 'innodb' || migratedTable.table_collation?.toLowerCase() !== 'utf8mb4_unicode_ci') {
          throw new Error(`${table} must use InnoDB and utf8mb4_unicode_ci; got ${migratedTable.engine}/${migratedTable.table_collation}`);
        }
      }
      const [fkCheck] = await verifyPool.execute(
        "SELECT constraint_name FROM information_schema.referential_constraints WHERE constraint_schema = DATABASE() AND constraint_name IN ('sub_hist_store_fk', 'sub_pay_sub_fk', 'sub_req_store_fk')",
      );
      if ((fkCheck as unknown[]).length !== 3) {
        throw new Error('expected M08 foreign keys (sub_hist_store_fk, sub_pay_sub_fk, sub_req_store_fk) missing after upgrade');
      }
      const manifestSha = sha256(JSON.stringify(priorSnapshot));
      console.log(`[mariadb:m08-upgrade] 0003 → 0007 → 0008; 38 unchanged table fingerprints (${manifestSha}); image SHA-256 ${photoSha}; nine ledger rows after re-run`);
      if (process.env.GITHUB_STEP_SUMMARY) {
        const { appendFile } = await import('node:fs/promises');
        await appendFile(process.env.GITHUB_STEP_SUMMARY, `## M08 migration upgrade acceptance\n\nMigrated 0000–0003 → 0007 → 0008 with existing linked catalog and seller records. Counts and hashes matched for 38 pre-existing tables (manifest SHA-256 \`${manifestSha}\`). The image hash matched and the migration ledger preserved eight entries plus one new entry after re-run. Verified M04/M07 tables and all 10 M08 tables.\n`);
      }
    } finally {
      await verifyPool.end();
    }
  } finally {
    await rm(legacyFolder, { recursive: true, force: true });
  }
}

void main().catch((error: unknown) => {
  const chain: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current && depth < 6; depth += 1) {
    const item = current as { name?: string; message?: string; stack?: string; code?: string; errno?: number; sqlState?: string; sqlMessage?: string; cause?: unknown };
    chain.push(`${item.name ?? 'Error'}${item.code ? ` code=${item.code}` : ''}${item.errno ? ` errno=${item.errno}` : ''}${item.sqlState ? ` sqlState=${item.sqlState}` : ''}: ${item.sqlMessage ?? item.message ?? 'unknown error'}`);
    current = item.cause;
  }
  const details = chain.join(' <- ');
  const message = `[mariadb:m08-upgrade] ${currentStage}: ${details}`;
  console.error(message);
  if (process.env.GITHUB_ACTIONS === 'true') {
    const escaped = message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
    process.stdout.write(`::error title=M08 migration upgrade failure::${escaped}\n`);
  }
  process.exitCode = 1;
});
