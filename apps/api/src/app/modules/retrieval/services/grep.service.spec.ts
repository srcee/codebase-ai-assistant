import { BadRequestException } from '@nestjs/common';
import type { DatabaseService } from '@codebase-ai/server-database';
import { testConfig } from '@codebase-ai/server-testing';
import { CANARY_SECRET, faker } from '@codebase-ai/shared-testing';
import {
  INVALID_PATTERN_MESSAGE,
  PATTERN_TOO_SLOW_MESSAGE,
} from '../constants/grep-messages';
import { EMPTY_GREP_OUTCOME } from '../types/grep-outcome';
import { GrepService } from './grep.service';

describe('GrepService', () => {
  const transaction = jest.fn();
  const service = () =>
    new GrepService(
      { db: { transaction } } as unknown as DatabaseService,
      testConfig(),
    );
  const request = (pattern = `needle ${CANARY_SECRET}`) => ({
    pattern,
    mode: 'regex' as const,
    caseSensitive: false,
    sourceIds: [faker.string.uuid()],
  });

  beforeEach(() => transaction.mockReset());

  it('does not touch the database without sources', async () => {
    await expect(
      service().search({ ...request(), sourceIds: [] }),
    ).resolves.toEqual(EMPTY_GREP_OUTCOME);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('answers a statement timeout with a fixed message', async () => {
    transaction.mockRejectedValue(
      Object.assign(new Error('canceling statement due to statement timeout'), {
        code: '57014',
      }),
    );

    const failure = await service()
      .search(request())
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(BadRequestException);
    expect((failure as BadRequestException).message).toBe(
      PATTERN_TOO_SLOW_MESSAGE,
    );
  });

  it('answers an invalid regular expression with a fixed message that omits the pattern', async () => {
    transaction.mockRejectedValue(
      Object.assign(new Error('Failed query'), {
        cause: Object.assign(
          new Error(`invalid regular expression: ${CANARY_SECRET}`),
          { code: '2201B' },
        ),
      }),
    );

    const failure = await service()
      .search(request())
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(BadRequestException);
    expect(JSON.stringify((failure as BadRequestException).getResponse())).toBe(
      JSON.stringify({
        message: INVALID_PATTERN_MESSAGE,
        error: 'Bad Request',
        statusCode: 400,
      }),
    );
  });

  it('rethrows any other failure unchanged', async () => {
    const failure = new Error('connection lost');
    transaction.mockRejectedValue(failure);

    await expect(service().search(request())).rejects.toBe(failure);
  });
});
