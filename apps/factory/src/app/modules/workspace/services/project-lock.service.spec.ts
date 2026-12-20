import { ProjectLockService } from './project-lock.service';

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

describe('ProjectLockService', () => {
  it('runs operations on one project one at a time, in order', async () => {
    const locks = new ProjectLockService();
    const events: string[] = [];
    let active = 0;
    let maxActive = 0;
    const run = (name: string, ms: number) =>
      locks.runExclusive('project', async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        events.push(`start ${name}`);
        await pause(ms);
        events.push(`end ${name}`);
        active -= 1;
      });

    await Promise.all([run('a', 30), run('b', 5), run('c', 1)]);

    expect(maxActive).toBe(1);
    expect(events).toEqual([
      'start a',
      'end a',
      'start b',
      'end b',
      'start c',
      'end c',
    ]);
  });

  it('keeps going after an operation fails', async () => {
    const locks = new ProjectLockService();
    const failing = locks.runExclusive('project', async () => {
      throw new Error('boom');
    });
    const next = locks.runExclusive('project', async () => 'done');

    await expect(failing).rejects.toThrow('boom');
    await expect(next).resolves.toBe('done');
  });

  it('lets different projects run in parallel', async () => {
    const locks = new ProjectLockService();
    let active = 0;
    let maxActive = 0;
    const run = (projectId: string) =>
      locks.runExclusive(projectId, async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await pause(20);
        active -= 1;
      });

    await Promise.all([run('one'), run('two')]);

    expect(maxActive).toBe(2);
  });
});
