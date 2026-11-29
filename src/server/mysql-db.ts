import type mysql from 'mysql2/promise';
import { createDb, createPool, runMigrations } from './db.js';

export type MySqlPool = mysql.Pool;
export type MySqlDb = ReturnType<typeof createDb>;

// Compatibility exports retained for explicit migration/schema scripts. The
// application runtime and DB utilities share the same validated pool config.
export const createMySqlPool = createPool;
export const createMySqlDb = createDb;
export const runMySqlMigrations = runMigrations;
