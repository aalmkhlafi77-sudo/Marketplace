import { defineConfig } from 'drizzle-kit';

// Default Drizzle commands target the active MySQL/MariaDB schema. PostgreSQL
// SQL under drizzle/ is historical and must never be applied to this runtime.
export default defineConfig({
  schema: './src/db/schema.mysql.ts',
  out: './drizzle/mysql',
  dialect: 'mysql',
  dbCredentials: {
    url: process.env.MYSQL_DATABASE_URL ?? 'mysql://marketplace:marketplace@127.0.0.1:3306/marketplace_dev',
  },
  strict: true,
  verbose: true,
});
