import { urlWithCredentials } from '@codebase-ai/server-testing';
import { CANARY_SECRET } from '@codebase-ai/shared-testing';
import { McpConfigError } from '../errors/mcp-config-error';
import { DEFAULT_API_URL, loadMcpConfig } from './mcp-config';

describe('loadMcpConfig', () => {
  it('uses the Docker stack and no token file by default', () => {
    const config = loadMcpConfig({});

    expect(config.apiUrl.href).toBe(`${DEFAULT_API_URL}/`);
    expect(config.tokenFile).toBeUndefined();
  });

  it('treats empty values as unset', () => {
    const config = loadMcpConfig({ CAA_API_URL: ' ', CAA_API_TOKEN_FILE: '' });

    expect(config.apiUrl.href).toBe(`${DEFAULT_API_URL}/`);
    expect(config.tokenFile).toBeUndefined();
  });

  it.each([
    ['http://127.0.0.1:3000', 'http://127.0.0.1:3000/'],
    ['http://localhost:28731/api', 'http://localhost:28731/api/'],
    ['http://[::1]:3000/api/', 'http://[::1]:3000/api/'],
  ])('accepts %s', (value, expected) => {
    expect(loadMcpConfig({ CAA_API_URL: value }).apiUrl.href).toBe(expected);
  });

  it('keeps the token file path for later reads', () => {
    const config = loadMcpConfig({ CAA_API_TOKEN_FILE: ' .local/token ' });

    expect(config.tokenFile).toBe('.local/token');
  });

  it.each([
    ['a remote host', 'http://example.com/api'],
    ['a private network address', 'http://192.168.1.20:3000'],
    ['https', 'https://localhost:3000'],
    ['credentials', urlWithCredentials('http://127.0.0.1:3000')],
    ['a query', 'http://127.0.0.1:3000/api?x=1'],
    ['a malformed value', 'not a url'],
  ])('rejects %s', (_label, value) => {
    expect(() => loadMcpConfig({ CAA_API_URL: value })).toThrow(McpConfigError);
  });

  it('does not echo the rejected value', () => {
    expect(() =>
      loadMcpConfig({
        CAA_API_URL: urlWithCredentials('http://evil.test', CANARY_SECRET),
      }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(CANARY_SECRET),
      }),
    );
  });
});
