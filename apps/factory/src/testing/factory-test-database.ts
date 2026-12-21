import { join } from 'node:path';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import {
  assertDisposableDatabase,
  DATABASE_SETUP_TIMEOUT_MS,
  testDatabaseUrl,
} from '@codebase-ai/server-database/testing';
import * as schema from '../app/database/schema';
import type { FactoryDatabaseService } from '../app/modules/database/database.service';

export type FactoryTestDb = NodePgDatabase<typeof schema>;

export interface FactoryTestDatabase {
  db: FactoryTestDb;
  pool: Pool;
  /** A stand-in for FactoryDatabaseService backed by the test database. */
  service: FactoryDatabaseService;
  clear: () => Promise<void>;
}

const migrationsFolder = join(__dirname, '..', '..', 'migrations');

async function prepare(
  baseUrl: string,
  suffix: string,
): Promise<FactoryTestDatabase> {
  assertDisposableDatabase(baseUrl);
  const url = new URL(baseUrl);
  const baseName = url.pathname.slice(1).replace(/_test$/, '');
  const name = `${baseName}_factory_${suffix}_test`;
  const admin = new Pool({ connectionString: baseUrl });
  try {
    const existing = await admin.query(
      'select 1 from pg_database where datname = $1',
      [name],
    );
    if (existing.rowCount === 0) await admin.query(`create database "${name}"`);
  } finally {
    await admin.end();
  }
  url.pathname = `/${name}`;
  const pool = new Pool({ connectionString: url.toString(), max: 5 });
  await pool.query('drop schema if exists public cascade');
  await pool.query('drop schema if exists drizzle cascade');
  await pool.query('create schema public');
  const db = drizzle(pool, { schema });
  await migrate(db, { migrationsFolder });
  const service = {
    db,
    requireDatabase: () => db,
  } as unknown as FactoryDatabaseService;
  return {
    db,
    pool,
    service,
    clear: async () => {
      await pool.query(
        'truncate factory_usage, factory_role_models, factory_artifacts, factory_rounds, factory_job_events, factory_jobs, factory_project_settings, factory_projects cascade',
      );
    },
  };
}

/**
 * Runs the suite only when TEST_DATABASE_URL is set. Each suite gets its own
 * database so suites running in parallel never share tables.
 */
export function describeWithFactoryDatabase(
  name: string,
  suffix: string,
  suite: (database: () => FactoryTestDatabase) => void,
): void {
  const url = testDatabaseUrl();
  if (!url) {
    console.warn(`TEST_DATABASE_URL is not set; skipping "${name}".`);
    describe.skip(name, () => suite(() => undefined as never));
    return;
  }
  describe(name, () => {
    let database: FactoryTestDatabase;
    beforeAll(async () => {
      database = await prepare(url, suffix);
    }, DATABASE_SETUP_TIMEOUT_MS);
    afterAll(async () => {
      await database?.pool.end();
    });
    beforeEach(async () => {
      await database.clear();
    });
    suite(() => database);
  });
}
