import { formatRelativeTime } from './format-relative-time';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

describe('formatRelativeTime', () => {
  it('says just now under a minute', () => {
    expect(formatRelativeTime(ago(20_000), NOW)).toBe('just now');
  });

  it.each([
    [5 * 60_000, '5 minutes ago'],
    [60_000, '1 minute ago'],
    [3 * 3_600_000, '3 hours ago'],
    [86_400_000, 'yesterday'],
    [4 * 86_400_000, '4 days ago'],
  ])('formats %d ms in the past as %s', (elapsed, expected) => {
    expect(formatRelativeTime(ago(elapsed), NOW)).toBe(expected);
  });
});
