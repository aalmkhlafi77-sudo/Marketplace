import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import * as schema from '../db/schema.mysql.js';

export type MySqlPool = mysql.Pool;
export type MySqlDb = ReturnType<typeof createMySqlDb>;

export function mysqlPoolOptions(databaseUrl: string, connectionLimit = 5): mysql.PoolOptions {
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
  return {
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
  };
}

export function createMySqlPool(databaseUrl: string, connectionLimit = 5): mysql.Pool {
  const pool = mysql.createPool(mysqlPoolOptions(databaseUrl, connectionLimit));
  pool.on('connection', (connection) => {
    void connection.query("SET SESSION time_zone = '+00:00'").catch(() => {
      console.error('[mysql] could not set UTC session timezone');
      connection.destroy();
    });
  });
  return pool;
}

export function createMySqlDb(pool: mysql.Pool) {
  return drizzle(pool, { schema, mode: 'default' });
}

/** MySQL DDL is not transactionally reversible; each migration is run explicitly and recorded by Drizzle. */
export async function runMySqlMigrations(
  databaseUrl: string,
  migrationsFolder = 'drizzle/mysql',
): Promise<void> {
  const pool = createMySqlPool(databaseUrl, 1);
  try {
    const db = createMySqlDb(pool);
    await migrate(db, { migrationsFolder });
  } finally {
    await pool.end();
  }
}
