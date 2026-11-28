import { loadConfig } from '../src/server/config.js';
import { runMigrations } from '../src/server/db.js';

const config = loadConfig();
console.log(`[migrate] target=${config.databaseUrl.replace(/:[^:@/]+@/, ':***@')}`);
await runMigrations(config.databaseUrl);
console.log('[migrate] done');
