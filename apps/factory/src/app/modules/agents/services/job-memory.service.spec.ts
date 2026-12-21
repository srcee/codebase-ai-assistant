import { faker } from '@codebase-ai/shared-testing';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import { factoryJobs } from '../../../database/schema/factory-jobs/table';
import { factoryRounds } from '../../../database/schema/factory-rounds/table';
import { jobInsertFactory } from '../../../../testing/factories/job.factory';
import { describeWithFactoryDatabase } from '../../../../testing/factory-test-database';
import { JobMemoryService } from './job-memory.service';

describeWithFactoryDatabase('JobMemoryService', 'memory', (database) => {
  const projectId = faker.string.uuid();

  const seedJob = async (
    status: string,
    paths: string[],
    options: { project?: string; verdict?: string; notes?: string } = {},
  ) => {
    const [job] = await database()
      .db.insert(factoryJobs)
      .values(
        jobInsertFactory.build({
          projectId: options.project ?? projectId,
          status,
          waitReason: ['merged', 'closed', 'rejected', 'failed'].includes(
            status,
          )
            ? null
            : 'awaiting_merge',
          finishedAt: new Date(),
        }),
      )
      .returning();
    const [round] = await database()
      .db.insert(factoryRounds)
      .values({ jobId: job.id, roundNumber: 1, changedPaths: paths })
      .returning();
    await database()
      .db.insert(factoryArtifacts)
      .values({
        jobId: job.id,
        roundId: round.id,
        kind: 'review_code',
        verdict: options.verdict ?? 'CHANGES',
        body: `finding ${job.issueNumber}`,
      });
    await database()
      .db.insert(factoryArtifacts)
      .values({
        jobId: job.id,
        roundId: round.id,
        kind: 'build_notes',
        body: `fix ${job.issueNumber}`,
      });
    return job;
  };

  const memory = () => new JobMemoryService(database().service);

  it('returns findings and the fix notes of merged jobs of the same project that touched the same files', async () => {
    const merged = await seedJob('merged', ['src/a.ts']);

    const parts = await memory().forPaths(projectId, faker.string.uuid(), [
      'src/a.ts',
      'src/b.ts',
    ]);

    expect(parts).toHaveLength(1);
    expect(parts[0].label).toBe('EARLIER FINDING 1');
    expect(parts[0].content).toContain(`finding ${merged.issueNumber}`);
    expect(parts[0].content).toContain(`fix ${merged.issueNumber}`);
  });

  it('never uses rejected, closed, failed, or open jobs, jobs of other projects, or the job itself', async () => {
    await seedJob('rejected', ['src/a.ts']);
    await seedJob('closed', ['src/a.ts']);
    await seedJob('failed', ['src/a.ts']);
    await seedJob('needs_human', ['src/a.ts']);
    await seedJob('merged', ['src/a.ts'], { project: faker.string.uuid() });
    const own = await seedJob('merged', ['src/a.ts']);

    await expect(
      memory().forPaths(projectId, own.id, ['src/a.ts']),
    ).resolves.toEqual([]);
  });

  it('skips merged jobs that touched other files, reviews that passed, and empty path lists', async () => {
    await seedJob('merged', ['src/other.ts']);
    await seedJob('merged', ['src/a.ts'], { verdict: 'PASS' });

    await expect(
      memory().forPaths(projectId, faker.string.uuid(), ['src/a.ts']),
    ).resolves.toEqual([]);
    await expect(
      memory().forPaths(projectId, faker.string.uuid(), []),
    ).resolves.toEqual([]);
  });

  it('limits how many earlier jobs it quotes', async () => {
    for (let count = 0; count < 5; count += 1)
      await seedJob('merged', ['src/a.ts']);

    const parts = await memory().forPaths(projectId, faker.string.uuid(), [
      'src/a.ts',
    ]);

    expect(parts).toHaveLength(3);
  });
});
