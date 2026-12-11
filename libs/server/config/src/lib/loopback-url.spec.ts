import { CANARY_SECRET } from '@codebase-ai/shared-testing';
import { LoopbackUrlError, validateLoopbackUrl } from './loopback-url';

const options = { name: 'TEST_URL' };

/** Adds userinfo at runtime, so no `user:password@host` literal reaches the secret scanner. */
function withCredentials(baseUrl: string, password = 'pw'): string {
  const url = new URL(baseUrl);
  url.username = 'user';
  url.password = password;
  return url.href;
}

describe('validateLoopbackUrl', () => {
  it.each([
    'http://localhost:11434',
    'http://127.0.0.1:11434',
    'http://127.0.0.1',
    'http://[::1]:11434',
    'http://LOCALHOST:11434/',
  ])('accepts %s', (url) => {
    expect(validateLoopbackUrl(url, options)).toBeInstanceOf(URL);
  });

  it.each([
    ['remote host', 'http://example.com:11434'],
    ['remote IP', 'http://203.0.113.10:11434'],
    ['private network IP', 'http://192.168.1.20:11434'],
    ['unspecified address', 'http://0.0.0.0:11434'],
    ['subdomain lookalike', 'http://localhost.evil.com:11434'],
    ['dns name for loopback', 'http://127.0.0.1.nip.io:11434'],
    ['trailing-dot localhost', 'http://localhost.:11434'],
    ['IPv4-mapped IPv6', 'http://[::ffff:127.0.0.1]:11434'],
    ['userinfo smuggling', 'http://127.0.0.1@evil.com:11434'],
    ['userinfo with loopback host', withCredentials('http://127.0.0.1:11434')],
    ['backslash authority trick', 'http://evil.com\\@127.0.0.1:11434'],
    ['backslash path trick', 'http://127.0.0.1\\@evil.com:11434'],
    ['https scheme', 'https://127.0.0.1:11434'],
    ['other scheme', 'ftp://127.0.0.1:11434'],
    ['path', 'http://127.0.0.1:11434/proxy'],
    ['query', 'http://127.0.0.1:11434/?target=evil.com'],
    ['fragment', 'http://127.0.0.1:11434/#x'],
    ['malformed', 'not a url'],
    ['empty', ''],
  ])('rejects %s', (_label, url) => {
    expect(() => validateLoopbackUrl(url, options)).toThrow(LoopbackUrlError);
  });

  it('names the setting in the message', () => {
    expect(() => validateLoopbackUrl('http://example.com', options)).toThrow(
      'TEST_URL host must be localhost, 127.0.0.1 or ::1',
    );
  });

  it('does not echo the rejected value', () => {
    expect(() =>
      validateLoopbackUrl(
        withCredentials('http://evil.com', CANARY_SECRET),
        options,
      ),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(CANARY_SECRET),
      }),
    );
  });

  describe('with a path allowed', () => {
    const withPath = { ...options, allowPath: true };

    it.each([
      'http://localhost:28731/api',
      'http://127.0.0.1:3000/',
      'http://[::1]:3000/api/v1',
    ])('accepts %s', (url) => {
      expect(validateLoopbackUrl(url, withPath).hostname).toBeTruthy();
    });

    it.each([
      ['query', 'http://127.0.0.1:3000/api?target=evil.com'],
      ['fragment', 'http://127.0.0.1:3000/api#x'],
      ['remote host', 'http://example.com/api'],
      ['credentials', withCredentials('http://127.0.0.1:3000/api')],
      ['https scheme', 'https://127.0.0.1:3000/api'],
    ])('still rejects a %s', (_label, url) => {
      expect(() => validateLoopbackUrl(url, withPath)).toThrow(
        LoopbackUrlError,
      );
    });
  });
});
