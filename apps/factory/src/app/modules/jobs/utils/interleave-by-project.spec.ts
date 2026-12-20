import { interleaveByProject } from './interleave-by-project';

describe('interleaveByProject', () => {
  it('alternates projects so a busy one cannot starve another', () => {
    const jobs = [
      { id: 'a1', projectId: 'a' },
      { id: 'a2', projectId: 'a' },
      { id: 'a3', projectId: 'a' },
      { id: 'b1', projectId: 'b' },
      { id: 'c1', projectId: 'c' },
    ];

    expect(interleaveByProject(jobs).map((job) => job.id)).toEqual([
      'a1',
      'b1',
      'c1',
      'a2',
      'a3',
    ]);
  });

  it('keeps the oldest waiting job of each project first', () => {
    const jobs = [
      { id: 'b1', projectId: 'b' },
      { id: 'a1', projectId: 'a' },
      { id: 'b2', projectId: 'b' },
    ];

    expect(interleaveByProject(jobs).map((job) => job.id)).toEqual([
      'b1',
      'a1',
      'b2',
    ]);
  });

  it('returns an empty list for no jobs', () => {
    expect(interleaveByProject([])).toEqual([]);
  });
});
