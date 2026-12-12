import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { faker } from '@codebase-ai/shared-testing';
import {
  DATABASE_SETUP_TIMEOUT_MS,
  describeWithDatabase,
  prepareDedicatedDatabase,
  resetSchema,
} from '../../testing';
import type { DatabaseHandle } from '../connection/create-database';

const MIGRATIONS = join(__dirname, '..', '..', '..', 'migrations');
const PROJECT_MIGRATION = '0007_projects_as_privacy_boundary.sql';

const migrationFiles = () =>
  readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith('.sql'))
    .sort();

async function apply(handle: DatabaseHandle, file: string): Promise<void> {
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
  for (const statement of sql.split('--> statement-breakpoint')) {
    if (statement.trim()) await handle.pool.query(statement);
  }
}

describeWithDatabase('projects as privacy boundary migration', (baseUrl) => {
  let handle: DatabaseHandle;

  const insert = async (
    table: string,
    values: Record<string, unknown>,
  ): Promise<string> => {
    const keys = Object.keys(values);
    const { rows } = await handle.pool.query<{ id: string }>(
      `insert into ${table} (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      keys.map((key) => values[key]),
    );
    return rows[0].id;
  };
  const day = (n: number) => new Date(2026, 0, n);
  const project = (name: string, day_: number) =>
    insert('projects', { name, created_at: day(day_) });
  const source = (
    name: string,
    privacyMode: 'local' | 'shareable',
    extra: Record<string, unknown> = { canonical_path: `/synthetic/${name}` },
  ) => insert('sources', { name, privacy_mode: privacyMode, ...extra });
  const link = (projectId: string, sourceId: string) =>
    insert('project_sources', { project_id: projectId, source_id: sourceId });

  beforeAll(async () => {
    handle = (await prepareDedicatedDatabase(baseUrl, 'project_migration'))
      .handle;
    await resetSchema(handle);
    for (const file of migrationFiles().filter((f) => f < PROJECT_MIGRATION)) {
      await apply(handle, file);
    }
  }, DATABASE_SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await handle?.pool.end();
  });

  it('gives every source its oldest project, creates one for the rest, and keeps a mode only when every received source was shareable', async () => {
    const [oldest, newer, empty, mixed] = [
      await project(`oldest-${faker.string.alpha(6)}`, 1),
      await project(`newer-${faker.string.alpha(6)}`, 2),
      await project(`empty-${faker.string.alpha(6)}`, 3),
      await project(`mixed-${faker.string.alpha(6)}`, 4),
    ];
    const inOne = await source('in-one', 'shareable');
    const inSeveral = await source('in-several', 'shareable');
    const localOne = await source('local-one', 'local');
    const sharedTwo = await source('shared-two', 'shareable');
    const orphanPublic = await source('orphan-public', 'shareable');
    const orphanPrivate = await source('orphan-private', 'local', {
      kind: 'document_collection',
      origin: 'upload',
    });
    await link(newer, inOne);
    await link(newer, inSeveral);
    await link(oldest, inSeveral);
    await link(mixed, localOne);
    await link(mixed, sharedTwo);

    await apply(handle, PROJECT_MIGRATION);

    const { rows: sources } = await handle.pool.query<{
      id: string;
      project_id: string;
      origin: string;
      project: string;
    }>(
      `select s.id, s.project_id, s.origin, p.name as project
       from sources s join projects p on p.id = s.project_id`,
    );
    const projectOf = (id: string) =>
      sources.find((row) => row.id === id)?.project_id;
    expect(projectOf(inOne)).toBe(newer);
    expect(projectOf(inSeveral)).toBe(oldest);
    expect(projectOf(localOne)).toBe(mixed);
    expect(projectOf(sharedTwo)).toBe(mixed);
    expect(sources.find((row) => row.id === orphanPublic)?.project).toBe(
      'orphan-public',
    );
    expect(sources.find((row) => row.id === orphanPrivate)?.project).toBe(
      'orphan-private',
    );
    expect(sources.every((row) => row.origin !== null)).toBe(true);
    expect(sources.find((row) => row.id === inOne)?.origin).toBe('folder');

    const { rows: projects } = await handle.pool.query<{
      id: string;
      name: string;
      privacy_mode: string;
      changed: boolean;
    }>(
      `select id, name, privacy_mode, privacy_mode_changed_at is not null as changed from projects`,
    );
    const modeOf = (name: string) =>
      projects.find((row) => row.name === name)?.privacy_mode;
    expect(projects.find((row) => row.id === oldest)?.privacy_mode).toBe(
      'shareable',
    );
    expect(projects.find((row) => row.id === newer)?.privacy_mode).toBe(
      'shareable',
    );
    expect(projects.find((row) => row.id === empty)?.privacy_mode).toBe(
      'local',
    );
    expect(projects.find((row) => row.id === mixed)?.privacy_mode).toBe(
      'local',
    );
    expect(modeOf('orphan-public')).toBe('shareable');
    expect(modeOf('orphan-private')).toBe('local');
    expect(projects.find((row) => row.id === mixed)?.changed).toBe(false);
  });
});
