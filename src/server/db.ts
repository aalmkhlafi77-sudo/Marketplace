import mysql, { type RowDataPacket } from 'mysql2/promise';
import type { Connection as CoreConnection } from 'mysql2';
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
    // mysql2's promise Pool emits the underlying core connection at runtime;
    // use its callback API here (a Promise query's .catch() is invalid).
    (connection as unknown as CoreConnection).query("SET SESSION time_zone = '+00:00'", (error) => {
      if (error) {
        console.error('[mysql] could not set UTC session timezone');
        connection.destroy();
      }
    });
  });
  return pool;
}

export function createDb(pool: Pool) {
  return drizzle(pool, { schema, mode: 'default' });
}

/** Serializes rare cross-process initialization tasks using a session-scoped DB advisory lock. */
export async function withNamedLock<T>(pool: Pool, name: string, timeoutSeconds: number, run: () => Promise<T>): Promise<T> {
  if (!name || name.length > 64) throw new Error('MySQL named lock must be 1–64 characters');
  if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 0 || timeoutSeconds > 60) throw new Error('invalid MySQL named lock timeout');
  const connection = await pool.getConnection();
  try {
    const [rows] = await connection.query<RowDataPacket[]>('SELECT GET_LOCK(?, ?) AS acquired', [name, timeoutSeconds]);
    if (Number(rows[0]?.acquired) !== 1) return await Promise.reject(new Error('DATABASE_LOCK_BUSY'));
    return await run();
  } finally {
    try {
      await connection.query('SELECT RELEASE_LOCK(?) AS released', [name]);
      connection.release();
    } catch (error) {
      console.error('[mysql] named lock release failed; destroying connection');
      connection.destroy();
      void error;
    }
  }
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
