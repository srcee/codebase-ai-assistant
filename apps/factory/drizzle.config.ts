import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './apps/factory/src/app/database/schema/index.ts',
  out: './apps/factory/migrations',
  dbCredentials: {
    url: process.env['FACTORY_DATABASE_URL'] ?? '',
  },
});
