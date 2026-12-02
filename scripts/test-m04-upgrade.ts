import { mkdtemp, mkdir, readFile, rm, writeFile, copyFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createPool, runMigrations } from '../src/server/db.js';

const databaseUrl = process.env.MYSQL_DATABASE_URL;
if (!databaseUrl) throw new Error('MYSQL_DATABASE_URL must be explicitly set for M04 migration-upgrade acceptance');
const migrationUrl: string = databaseUrl;
let currentStage = 'initialize migration-upgrade acceptance';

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

    currentStage = 'apply migrations 0004–0005 to legacy data';
    await runMigrations(migrationUrl, root);
    currentStage = 'verify preserved legacy row and migrated schema';
    const verifyPool = createPool(migrationUrl, 1);
    try {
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
      console.log(`[mariadb:m07-upgrade] upgraded legacy data through 0005 and retained category ${slug}`);
      if (process.env.GITHUB_STEP_SUMMARY) {
        const { appendFile } = await import('node:fs/promises');
        await appendFile(process.env.GITHUB_STEP_SUMMARY, `## M07 migration upgrade acceptance\n\nApplied migrations 0000–0003, seeded existing category \`${slug}\`, upgraded through 0005, verified the original row, M04 media/inquiry schema, and all eight M07 messaging tables.\n`);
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
  const message = `[mariadb:m07-upgrade] ${currentStage}: ${details}`;
  console.error(message);
  if (process.env.GITHUB_ACTIONS === 'true') {
    const escaped = message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
    process.stdout.write(`::error title=M07 migration upgrade failure::${escaped}\n`);
  }
  process.exitCode = 1;
});
