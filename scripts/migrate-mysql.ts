import { runMySqlMigrations } from '../src/server/mysql-db.js';

const databaseUrl = process.env.MYSQL_DATABASE_URL;
if (!databaseUrl) throw new Error('MYSQL_DATABASE_URL must be explicitly set for MySQL migrations');
const migrationUrl = databaseUrl;

async function main() {
  try {
    await runMySqlMigrations(migrationUrl);
    console.log('[migrate:mysql] migrations applied');
  } catch (error) {
    console.error('[migrate:mysql] migration failed; inspect the database migration ledger before retrying because DDL may have committed partially');
    console.error(error instanceof Error ? error.message : 'unknown database error');
    process.exitCode = 1;
  }
}

void main();
