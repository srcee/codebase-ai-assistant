import { parseCodexEvents } from './parse-codex-events';

const lines = (...events: Array<Record<string, unknown>>) =>
  events.map((event) => JSON.stringify(event)).join('\n');

describe('parseCodexEvents', () => {
  it('takes the last agent message and adds up the usage of every turn', () => {
    const output = lines(
      { type: 'thread.started', thread_id: 't' },
      { type: 'turn.started' },
      {
        type: 'item.completed',
        item: { type: 'agent_message', text: 'first' },
      },
      {
        type: 'turn.completed',
        usage: {
          input_tokens: 1000,
          cached_input_tokens: 400,
          output_tokens: 50,
        },
      },
      { type: 'turn.started' },
      {
        type: 'item.completed',
        item: { type: 'agent_message', text: 'Done: added tests.' },
      },
      {
        type: 'turn.completed',
        usage: { input_tokens: 500, cached_input_tokens: 0, output_tokens: 20 },
      },
    );

    expect(parseCodexEvents(output, 0)).toEqual({
      summary: 'Done: added tests.',
      usage: { input: 1100, output: 70, cacheRead: 400, cacheWrite: 0 },
      exitReason: 'completed',
      rateLimited: false,
    });
  });

  it('ignores retry errors but fails on a failed turn or exit code', () => {
    const retries = lines(
      { type: 'error', message: 'stream error; retrying 1/5' },
      {
        type: 'turn.completed',
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    );

    expect(parseCodexEvents(retries, 0).exitReason).toBe('completed');
    expect(parseCodexEvents(retries, 1).exitReason).toBe('error');
    expect(
      parseCodexEvents(lines({ type: 'turn.failed', message: 'boom' }), 0)
        .exitReason,
    ).toBe('error');
  });

  it('notices a rate limit and reports no usage when no turn finished', () => {
    const output = lines(
      { type: 'error', message: 'unexpected status 429 Too Many Requests' },
      { type: 'turn.failed', message: '429' },
    );

    expect(parseCodexEvents(output, 1)).toMatchObject({
      usage: null,
      rateLimited: true,
      exitReason: 'error',
    });
  });

  it('skips lines that are not events', () => {
    expect(
      parseCodexEvents('warning\n{broken\n{"no":"type"}\n', 0),
    ).toMatchObject({ summary: '', usage: null, exitReason: 'completed' });
  });
});
