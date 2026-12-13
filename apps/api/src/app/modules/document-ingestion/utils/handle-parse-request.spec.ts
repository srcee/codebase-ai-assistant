import { CANARY_SECRET } from '@codebase-ai/shared-testing';
import { handleParseRequest } from './handle-parse-request';
import * as parsing from './parse-document';

describe('handleParseRequest', () => {
  afterEach(() => jest.restoreAllMocks());

  const request = {
    format: 'markdown' as const,
    bytes: new TextEncoder().encode('# Roles\n\nText.\n'),
    limits: { chunkMaxChars: 2000, chunkOverlapChars: 200 },
    caps: { maxCells: 1000, maxPages: 100, maxUncompressedBytes: 1024 * 1024 },
  };

  it('returns the parse result', async () => {
    await expect(handleParseRequest(request)).resolves.toMatchObject({
      kind: 'chunks',
    });
  });

  it.each([
    [
      'throws',
      () => {
        throw new Error(`parser quoted ${CANARY_SECRET}`);
      },
    ],
    [
      'rejects',
      () => Promise.reject(new Error(`parser quoted ${CANARY_SECRET}`)),
    ],
  ])(
    'turns a parser that %s into a failure code without its message',
    async (_, implementation) => {
      jest.spyOn(parsing, 'parseDocument').mockImplementation(implementation);
      const result = await handleParseRequest(request);
      expect(result).toEqual({ kind: 'failed', code: 'parse_failed' });
      expect(JSON.stringify(result)).not.toContain(CANARY_SECRET);
    },
  );
});
