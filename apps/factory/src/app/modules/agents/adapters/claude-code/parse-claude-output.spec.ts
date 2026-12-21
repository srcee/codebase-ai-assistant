import { parseClaudeOutput } from './parse-claude-output';

const result = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: 'Added the endpoint.',
    num_turns: 4,
    usage: {
      input_tokens: 1200,
      output_tokens: 300,
      cache_read_input_tokens: 5000,
      cache_creation_input_tokens: 100,
    },
    ...overrides,
  });

describe('parseClaudeOutput', () => {
  it('reads the summary and every kind of token from a finished run', () => {
    expect(parseClaudeOutput(result(), 0)).toEqual({
      summary: 'Added the endpoint.',
      usage: { input: 1200, output: 300, cacheRead: 5000, cacheWrite: 100 },
      exitReason: 'completed',
      rateLimited: false,
    });
  });

  it('reports a run that hit the turn limit', () => {
    expect(
      parseClaudeOutput(
        result({ subtype: 'error_max_turns', is_error: false }),
        1,
      ),
    ).toMatchObject({ exitReason: 'max_turns' });
    expect(
      parseClaudeOutput(result({ terminal_reason: 'max_turns' }), 0),
    ).toMatchObject({ exitReason: 'max_turns' });
  });

  it('treats an error result as an error even when the subtype says success', () => {
    expect(
      parseClaudeOutput(
        result({ is_error: true, result: 'API Error: connection refused' }),
        1,
      ),
    ).toMatchObject({ exitReason: 'error', rateLimited: false });
  });

  it('notices a rate limit', () => {
    expect(
      parseClaudeOutput(result({ is_error: true, api_error_status: 429 }), 1),
    ).toMatchObject({ exitReason: 'error', rateLimited: true });
  });

  it('treats a non-zero exit code as a failure', () => {
    expect(parseClaudeOutput(result(), 2)).toMatchObject({
      exitReason: 'error',
    });
  });

  it('finds the result after other lines and reports no usage when there is none', () => {
    const output = `warning: something\n${result({ usage: undefined })}\n`;

    expect(parseClaudeOutput(output, 0)).toMatchObject({
      usage: null,
      exitReason: 'completed',
    });
  });

  it('treats output that is not a result as an error without usage', () => {
    for (const output of ['', 'not json', '{"type":"other"}']) {
      expect(parseClaudeOutput(output, 0)).toEqual({
        summary: '',
        usage: null,
        exitReason: 'error',
        rateLimited: false,
      });
    }
  });

  it('cuts a very long summary', () => {
    const { summary } = parseClaudeOutput(
      result({ result: 'x'.repeat(50_000) }),
      0,
    );

    expect(summary).toHaveLength(20_000);
  });
});
