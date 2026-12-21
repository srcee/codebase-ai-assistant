import { acceptsWaitReason, canTransition } from './job-transitions';

describe('job transitions for the build loop', () => {
  it('lets a job whose reviews passed wait for a merge', () => {
    expect(canTransition('review', 'awaiting_merge', false)).toBe(true);
  });

  it('lets a job return to build from a failed gate or requested changes', () => {
    expect(canTransition('gate', 'build', false)).toBe(true);
    expect(canTransition('review', 'build', false)).toBe(true);
  });

  it('accepts the runtime and runner reasons only on needs_human', () => {
    for (const reason of ['runtime_limit', 'runner_unavailable'] as const) {
      expect(acceptsWaitReason('needs_human', reason)).toBe(true);
      expect(acceptsWaitReason('build', reason)).toBe(false);
    }
  });
});
