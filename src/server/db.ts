import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import * as schema from '../db/schema.mysql.js';

export type Pool = mysql.Pool;
export type Db = ReturnType<typeof createDb>;

export function createPool(databaseUrl: string, connectionLimit = 5): Pool {
  const url = new URL(databaseUrl);
  if (!['mysql:', 'mariadb:'].includes(url.protocol)) {
    throw new Error('MYSQL_DATABASE_URL must use mysql:// or mariadb://');
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!url.hostname || !database) throw new Error('MYSQL_DATABASE_URL must include host and database');
  const port = url.port ? Number(url.port) : 3306;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('MYSQL_DATABASE_URL port is invalid');
  if (!Number.isInteger(connectionLimit) || connectionLimit < 1 || connectionLimit > 10) {
    throw new Error('MySQL pool size must be between 1 and 10');
  }
  const pool = mysql.createPool({
    host: url.hostname,
    port,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
    connectionLimit,
    waitForConnections: true,
    queueLimit: 0,
    connectTimeout: 10_000,
    charset: 'UTF8MB4_UNICODE_CI',
    timezone: 'Z',
    supportBigNumbers: true,
    bigNumberStrings: true,
    multipleStatements: false,
  });
  pool.on('connection', (connection) => {
    void connection.query("SET SESSION time_zone = '+00:00'").catch(() => {
      console.error('[mysql] could not set UTC session timezone');
      connection.destroy();
    });
  });
  return pool;
}

export function createDb(pool: Pool) {
  return drizzle(pool, { schema, mode: 'default' });
}

/** MySQL DDL is non-transactional; migrations are explicitly isolated from PostgreSQL history. */
export async function runMigrations(
  databaseUrl: string,
  migrationsFolder = 'drizzle/mysql',
): Promise<void> {
  const pool = createPool(databaseUrl, 1);
  try {
    await migrate(createDb(pool), { migrationsFolder });
  } finally {
    await pool.end();
  }
}
