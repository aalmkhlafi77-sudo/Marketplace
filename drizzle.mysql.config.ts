import { defineConfig } from 'drizzle-kit';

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
