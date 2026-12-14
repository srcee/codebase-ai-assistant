import { PgDialect } from 'drizzle-orm/pg-core';
import { sql, type SQL } from 'drizzle-orm';
import { CANARY_SECRET } from '@codebase-ai/shared-testing';
import { buildLineMatcher } from './build-line-matcher';

const render = (statement: SQL) => new PgDialect().sqlToQuery(statement);
const chunkContent = sql`chunks.content`;

describe('buildLineMatcher', () => {
  it('compares exact text case-insensitively as bound parameters', () => {
    const matcher = buildLineMatcher('Find.Me', 'exact', false, chunkContent);

    expect(render(matcher.line)).toMatchObject({
      sql: 'strpos(lower(lines.line_text), lower($1::text)) > 0',
      params: ['Find.Me'],
    });
    expect(matcher.chunk).toBeDefined();
  });

  it('compares exact text case-sensitively', () => {
    const matcher = buildLineMatcher('Find', 'exact', true, chunkContent);

    expect(render(matcher.line).sql).toBe(
      'strpos(lines.line_text, $1::text) > 0',
    );
  });

  it('turns a word into an escaped regex with edges only next to word characters', () => {
    const word = buildLineMatcher('a.b', 'word', true, chunkContent);
    const symbols = buildLineMatcher('::', 'word', true, chunkContent);

    expect(render(word.line).sql).toBe('lines.line_text ~ $1::text');
    expect(render(word.line).params).toEqual([
      '(^|[^[:alnum:]_])a\\.b($|[^[:alnum:]_])',
    ]);
    expect(render(symbols.line).params).toEqual(['::']);
    expect(word.chunk).toBeDefined();
  });

  it('passes a regex through unchanged and has no chunk prefilter', () => {
    const matcher = buildLineMatcher(
      '^foo(bar)?$',
      'regex',
      false,
      chunkContent,
    );

    expect(render(matcher.line)).toMatchObject({
      sql: 'lines.line_text ~* $1::text',
      params: ['^foo(bar)?$'],
    });
    expect(matcher.chunk).toBeUndefined();
  });

  it.each(['exact', 'word', 'regex'] as const)(
    'never writes the pattern into the statement in %s mode',
    (mode) => {
      const matcher = buildLineMatcher(
        CANARY_SECRET,
        mode,
        false,
        chunkContent,
      );
      const statements = [
        matcher.line,
        ...(matcher.chunk ? [matcher.chunk] : []),
      ];

      for (const statement of statements) {
        expect(render(statement).sql).not.toContain(CANARY_SECRET);
      }
    },
  );
});
