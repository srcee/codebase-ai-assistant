import { DEFAULT_RETRY_AFTER_MS, parseRetryAfter } from './parse-retry-after';

describe('parseRetryAfter', () => {
  const now = Date.parse('2030-01-01T00:00:00Z');

  it('reads seconds', () => {
    expect(parseRetryAfter('7', now)).toBe(7000);
  });

  it('reads an HTTP date', () => {
    expect(parseRetryAfter('Tue, 01 Jan 2030 00:00:12 GMT', now)).toBe(12_000);
  });

  it.each([null, '', 'soon', 'Mon, 31 Dec 2029 00:00:00 GMT'])(
    'falls back to the default for %p',
    (header) => {
      expect(parseRetryAfter(header, now)).toBe(DEFAULT_RETRY_AFTER_MS);
    },
  );

  it('caps a very long wait', () => {
    expect(parseRetryAfter('999999', now)).toBe(3_600_000);
  });
});
