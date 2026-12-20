import { parseInline, parseMarkdown } from './parse-markdown';

describe('parseMarkdown', () => {
  it('reads the checks report: heading, paragraph, list, and fenced output', () => {
    const blocks = parseMarkdown(
      [
        '## Checks: Failed',
        '',
        'The checks command exited with a non-zero code.',
        '',
        '- Command: `npm test`',
        '- Exit code: 1',
        '',
        '### Output',
        '',
        '```text',
        'line one',
        '',
        'line two',
        '```',
        '',
      ].join('\n'),
    );

    expect(blocks).toEqual([
      { kind: 'heading', level: 3, text: 'Checks: Failed' },
      {
        kind: 'paragraph',
        text: 'The checks command exited with a non-zero code.',
      },
      {
        kind: 'list',
        items: ['Command: `npm test`', 'Exit code: 1'],
      },
      { kind: 'heading', level: 4, text: 'Output' },
      { kind: 'code', text: 'line one\n\nline two' },
    ]);
  });

  it('keeps a longer fence open until the matching close, so output with backticks stays code', () => {
    const blocks = parseMarkdown(
      ['````text', '```', 'inner', '```', '````'].join('\n'),
    );

    expect(blocks).toEqual([{ kind: 'code', text: '```\ninner\n```' }]);
  });

  it('never turns markup in the output into anything but text', () => {
    const blocks = parseMarkdown('```text\n<script>alert(1)</script>\n```');

    expect(blocks).toEqual([
      { kind: 'code', text: '<script>alert(1)</script>' },
    ]);
  });

  it('joins wrapped paragraph lines and handles Windows line endings', () => {
    expect(parseMarkdown('one\r\ntwo\r\n\r\nthree')).toEqual([
      { kind: 'paragraph', text: 'one two' },
      { kind: 'paragraph', text: 'three' },
    ]);
  });
});

describe('parseInline', () => {
  it('splits code and bold from text', () => {
    expect(parseInline('Run `npm test` for **all** checks')).toEqual([
      { kind: 'text', text: 'Run ' },
      { kind: 'code', text: 'npm test' },
      { kind: 'text', text: ' for ' },
      { kind: 'bold', text: 'all' },
      { kind: 'text', text: ' checks' },
    ]);
  });

  it('returns plain text unchanged', () => {
    expect(parseInline('nothing special')).toEqual([
      { kind: 'text', text: 'nothing special' },
    ]);
  });
});
