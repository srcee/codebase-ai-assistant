import { projectStatus } from './project-status';

describe('projectStatus', () => {
  it.each([
    [[], 'No sources'],
    [['ready', 'ready'], 'Ready'],
    [['ready', 'registered'], 'Not indexed'],
    [['ready', 'indexing'], 'Indexing'],
    [['indexing', 'failed', 'failed'], '2 failed'],
  ] as const)('reads %j as %s', (statuses, label) => {
    expect(projectStatus(statuses).label).toBe(label);
  });
});
