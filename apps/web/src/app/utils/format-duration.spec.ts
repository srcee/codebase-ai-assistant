import { formatDuration } from './format-duration';

describe('formatDuration', () => {
  it.each([
    [0, '<1 s'],
    [400, '<1 s'],
    [14_000, '14 s'],
    [60_000, '1 min'],
    [96_000, '1 min 36 s'],
    [3_600_000, '1 h'],
    [7_500_000, '2 h 5 min'],
    [-5, '<1 s'],
  ])('formats %d ms as %s', (milliseconds, expected) => {
    expect(formatDuration(milliseconds)).toBe(expected);
  });
});
