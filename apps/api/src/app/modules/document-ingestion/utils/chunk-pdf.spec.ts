import type { PdfHeading, PdfLine } from '../types/pdf-line';
import { chunkPdf } from './chunk-pdf';

const LIMITS = { chunkMaxChars: 2000, chunkOverlapChars: 200 };

const line = (page: number, text: string, baseline: number): PdfLine => ({
  page,
  text,
  size: 11,
  baseline,
  pageHeight: 792,
});
const heading = (
  lineIndex: number,
  level: number,
  name: string,
  lineCount = 0,
): PdfHeading => ({ level, name, lineIndex, lineCount });

describe('chunkPdf', () => {
  it('keeps line breaks inside a paragraph and joins a word that a hyphen split', () => {
    const chunks = chunkPdf(
      [
        line(1, '- approve requests', 700),
        line(1, '- review environ-', 686),
        line(1, 'ment changes', 672),
        line(1, 'A well-', 658),
        line(1, 'Known term', 644),
      ],
      [],
      LIMITS,
    );

    expect(chunks).toHaveLength(1);
    expect(chunks[0].content).toBe(
      '- approve requests\n- review environment changes\nA well-\nKnown term',
    );
  });

  it('starts a new paragraph at a wide gap or a page break', () => {
    const [chunk] = chunkPdf(
      [
        line(1, 'First paragraph.', 700),
        line(1, 'Second paragraph.', 650),
        line(2, 'Third paragraph.', 700),
      ],
      [],
      LIMITS,
    );

    expect(chunk.content).toBe(
      'First paragraph.\n\nSecond paragraph.\n\nThird paragraph.',
    );
  });

  it('nests headings by level and leaves the heading lines out of the text', () => {
    const chunks = chunkPdf(
      [
        line(1, 'Roles', 740),
        line(1, 'Intro text.', 700),
        line(1, 'Reviewer', 650),
        line(1, 'Reviewer text.', 610),
        line(2, 'Admin', 740),
        line(2, 'Admin text.', 700),
        line(2, 'Billing', 650),
        line(2, 'Billing text.', 610),
      ],
      [
        heading(0, 1, 'Roles', 1),
        heading(2, 2, 'Reviewer', 1),
        heading(4, 2, 'Admin', 1),
        heading(6, 1, 'Billing', 1),
      ],
      LIMITS,
    );

    expect(chunks.map((chunk) => [chunk.locator, chunk.content])).toEqual([
      [
        { kind: 'section', headingPath: ['Roles'], page: 1 },
        'Roles\n\nIntro text.',
      ],
      [
        { kind: 'section', headingPath: ['Roles', 'Reviewer'], page: 1 },
        'Roles > Reviewer\n\nReviewer text.',
      ],
      [
        { kind: 'section', headingPath: ['Roles', 'Admin'], page: 2 },
        'Roles > Admin\n\nAdmin text.',
      ],
      [
        { kind: 'section', headingPath: ['Billing'], page: 2 },
        'Billing\n\nBilling text.',
      ],
    ]);
  });

  it('opens a heading that stands in front of its lines or after the last line', () => {
    const chunks = chunkPdf(
      [line(1, 'Text.', 700)],
      [heading(0, 1, 'Before'), heading(1, 1, 'After')],
      LIMITS,
    );

    expect(chunks.map((chunk) => chunk.locator)).toEqual([
      { kind: 'section', headingPath: ['Before'], page: 1 },
    ]);
  });

  it('names a heading without text and cuts a long one', () => {
    const [empty, long] = chunkPdf(
      [line(1, 'One.', 700), line(1, 'Two.', 640)],
      [heading(0, 1, ''), heading(1, 1, 'x'.repeat(500))],
      LIMITS,
    );

    expect(empty.locator).toMatchObject({ headingPath: ['(untitled)'] });
    expect(
      long.locator.kind === 'section' && long.locator.headingPath[0].length,
    ).toBe(200);
  });

  it('makes no chunks from no lines', () => {
    expect(chunkPdf([], [], LIMITS)).toEqual([]);
  });
});
