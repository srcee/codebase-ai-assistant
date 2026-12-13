import { pageLines, type PdfTextItem } from './pdf-page-lines';

const PAGE = { page: 3, bottom: 0, height: 792 };

const item = (
  str: string,
  x: number,
  y: number,
  size = 11,
  extra: Partial<PdfTextItem> = {},
): PdfTextItem => ({
  str,
  transform: [size, 0, 0, size, x, y],
  width: str.length * size * 0.5,
  ...extra,
});

describe('pageLines', () => {
  it('joins the items on one baseline, adding a space only where there is a gap', () => {
    const lines = pageLines(
      [
        item('Revi', 72, 700),
        item('ewer', 72 + 4 * 5.5, 700),
        item('approves', 72 + 8 * 5.5 + 6, 700),
      ],
      PAGE,
    );

    expect(lines).toEqual([
      {
        page: 3,
        text: 'Reviewer approves',
        size: 11,
        baseline: 700,
        pageHeight: 792,
      },
    ]);
  });

  it('starts a new line when the baseline moves, in drawing order', () => {
    const lines = pageLines(
      [item('second', 72, 600), item('first', 72, 700), item('third', 72, 650)],
      PAGE,
    );

    expect(lines.map((line) => line.text)).toEqual([
      'second',
      'first',
      'third',
    ]);
  });

  it('keeps a superscript on the line of its base text', () => {
    const lines = pageLines(
      [item('Note', 72, 700), item('1', 72 + 22, 704, 7)],
      PAGE,
    );

    expect(lines).toMatchObject([{ text: 'Note1', size: 11 }]);
  });

  it('ends a line at an end-of-line mark and when the text jumps back to the left', () => {
    const lines = pageLines(
      [
        item('left column', 72, 700, 11, { hasEOL: true }),
        item('right', 300, 700),
        item('another column', 72, 700),
      ],
      PAGE,
    );

    expect(lines.map((line) => line.text)).toEqual([
      'left column',
      'right',
      'another column',
    ]);
  });

  it('measures baselines from the bottom of the visible area', () => {
    const [line] = pageLines([item('text', 72, 750)], {
      page: 1,
      bottom: 50,
      height: 700,
    });

    expect(line).toMatchObject({ baseline: 700, pageHeight: 700 });
  });

  it('drops rotated text, empty items, and items without a size', () => {
    const lines = pageLines(
      [
        { str: 'WATERMARK', transform: [8, 8, -8, 8, 100, 100], width: 80 },
        { str: 'sidebar', transform: [0, 11, -11, 0, 20, 100], width: 40 },
        item('', 72, 700, 11, { hasEOL: true }),
        { str: 'hidden', transform: [11, 0, 0, 0, 72, 700], width: 30 },
        item('body', 72, 650),
      ],
      PAGE,
    );

    expect(lines.map((line) => line.text)).toEqual(['body']);
  });

  it('turns control characters into spaces and drops lines left empty', () => {
    const lines = pageLines(
      [
        item('a\u0000b\u0007c', 72, 700),
        item('\u0000\u0000', 72, 650),
        item('  ', 72, 600),
      ],
      PAGE,
    );

    expect(lines.map((line) => line.text)).toEqual(['a b c']);
  });

  it('takes the size of the line from its longest item', () => {
    const [line] = pageLines(
      [item('W', 72, 700, 30), item('hat the body says', 90, 700, 11)],
      PAGE,
    );

    expect(line.size).toBe(11);
  });
});
