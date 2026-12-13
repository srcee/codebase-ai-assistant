import type { PdfLine } from '../types/pdf-line';
import { outlineHeadings, sizeHeadings } from './pdf-headings';

const line = (
  page: number,
  text: string,
  size = 11,
  baseline = 700,
): PdfLine => ({
  page,
  text,
  size,
  baseline,
  pageHeight: 792,
});

describe('outlineHeadings', () => {
  const lines = [
    line(1, 'Roles'),
    line(1, 'Every user has one role.'),
    line(2, 'Access'),
    line(2, 'control matrix'),
    line(2, 'Details follow.'),
  ];

  it('finds the lines that hold a title, ignoring case, spacing, and punctuation', () => {
    expect(
      outlineHeadings(lines, [{ title: '  ROLES: ', level: 1, page: 1 }]),
    ).toEqual([{ level: 1, name: '  ROLES: ', lineIndex: 0, lineCount: 1 }]);
  });

  it('finds a title that wraps over several lines', () => {
    expect(
      outlineHeadings(lines, [
        { title: 'Access control matrix', level: 2, page: 2 },
      ]),
    ).toEqual([
      { level: 2, name: 'Access control matrix', lineIndex: 2, lineCount: 2 },
    ]);
  });

  it('puts a title that is not in the text at the top of its page', () => {
    expect(
      outlineHeadings(lines, [{ title: 'Appendix', level: 1, page: 2 }]),
    ).toEqual([{ level: 1, name: 'Appendix', lineIndex: 2, lineCount: 0 }]);
  });

  it('puts an entry past the last page after the last line', () => {
    expect(
      outlineHeadings(lines, [{ title: 'Index', level: 1, page: 9 }]),
    ).toEqual([{ level: 1, name: 'Index', lineIndex: 5, lineCount: 0 }]);
  });

  it('matches repeated titles one after the other, never behind the previous match', () => {
    const repeated = [
      line(1, 'Notes'),
      line(1, 'First.'),
      line(1, 'Notes'),
      line(1, 'Second.'),
    ];

    expect(
      outlineHeadings(repeated, [
        { title: 'Notes', level: 1, page: 1 },
        { title: 'Notes', level: 1, page: 1 },
      ]).map((heading) => heading.lineIndex),
    ).toEqual([0, 2]);
  });

  it('leaves out entries whose title has no letters or digits', () => {
    expect(
      outlineHeadings(lines, [{ title: '***', level: 1, page: 1 }]),
    ).toEqual([]);
  });
});

describe('sizeHeadings', () => {
  const body = (page: number, text: string, baseline = 600) =>
    line(page, text, 11, baseline);

  it('ranks the larger font sizes as levels, largest first', () => {
    const lines = [
      line(1, 'Guide', 24, 740),
      line(1, 'Roles', 16, 700),
      body(1, 'Every user has exactly one role and nothing else.'),
      line(1, 'Reviewer', 16, 500),
      line(1, 'Notes', 13, 450),
      body(1, 'Reviewers approve requests.', 400),
    ];

    expect(sizeHeadings(lines).map(({ level, name }) => [level, name])).toEqual(
      [
        [1, 'Guide'],
        [2, 'Roles'],
        [2, 'Reviewer'],
        [3, 'Notes'],
      ],
    );
  });

  it('merges the lines of a heading that wraps', () => {
    const lines = [
      line(1, 'Access control', 16, 700),
      line(1, 'for reviewers', 16, 680),
      body(1, 'Reviewers approve requests and nothing else at all.'),
    ];

    expect(sizeHeadings(lines)).toEqual([
      {
        level: 1,
        name: 'Access control for reviewers',
        lineIndex: 0,
        lineCount: 2,
      },
    ]);
  });

  it('does not merge headings that are far apart or on different pages', () => {
    const lines = [
      line(1, 'One', 16, 700),
      line(1, 'Two', 16, 600),
      line(2, 'Three', 16, 600),
      body(2, 'Text in the body that makes the body size clear.', 500),
    ];

    expect(sizeHeadings(lines).map((heading) => heading.name)).toEqual([
      'One',
      'Two',
      'Three',
    ]);
  });

  it('caps the levels, and does not read a long line or a body-sized line as a heading', () => {
    const sizes = [30, 26, 22, 18, 14];
    const lines = [
      ...sizes.map((size, index) =>
        line(1, `H${size}`, size, 760 - index * 30),
      ),
      line(1, 'x'.repeat(200), 20, 500),
      body(1, 'Body text that sets the common size. '.repeat(10), 400),
      line(1, 'Slightly larger body text', 11.5, 300),
    ];

    expect(sizeHeadings(lines).map((heading) => heading.level)).toEqual([
      1, 2, 3, 4, 4,
    ]);
  });

  it('finds no headings without larger text', () => {
    expect(sizeHeadings([body(1, 'Just text.')])).toEqual([]);
    expect(sizeHeadings([])).toEqual([]);
  });
});
