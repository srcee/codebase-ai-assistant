import { buildPdf, type FixturePdfPage } from '@codebase-ai/server-testing';
import { parsePdf } from './parse-pdf';

const LIMITS = { chunkMaxChars: 2000, chunkOverlapChars: 200 };
const CAPS = {
  maxCells: 1000,
  maxPages: 50,
  maxUncompressedBytes: 1024 * 1024,
};

const chunksOf = async (
  pages: readonly FixturePdfPage[],
  options?: Parameters<typeof buildPdf>[1],
  limits = LIMITS,
) => {
  const result = await parsePdf(buildPdf(pages, options), limits, CAPS);
  if (result.kind !== 'chunks') throw new Error(`Skipped: ${result.kind}`);
  return result.chunks;
};

const heading = (text: string, size: number) => ({ text, size, bold: true });

describe('parsePdf', () => {
  it('chunks by font-size headings and cites the page each section starts on', async () => {
    const chunks = await chunksOf([
      {
        lines: [
          heading('Roles', 20),
          'Every user has exactly one role.',
          { ...heading('Reviewer', 16), gap: 10 },
          'A reviewer approves or rejects change requests.',
        ],
      },
      {
        lines: [heading('Admin', 16), 'An admin manages projects and members.'],
      },
    ]);

    expect(chunks.map((chunk) => chunk.locator)).toEqual([
      { kind: 'section', headingPath: ['Roles'], page: 1 },
      { kind: 'section', headingPath: ['Roles', 'Reviewer'], page: 1 },
      { kind: 'section', headingPath: ['Roles', 'Admin'], page: 2 },
    ]);
    expect(chunks[1]).toMatchObject({
      title: 'Roles > Reviewer',
      contentKind: 'prose',
      content:
        'Roles > Reviewer\n\nA reviewer approves or rejects change requests.',
    });
  });

  it('uses the outline for headings, with its nesting as levels', async () => {
    const chunks = await chunksOf(
      [
        {
          lines: [
            'Roles',
            'Every user has exactly one role.',
            'Reviewer',
            'A reviewer approves change requests.',
          ],
        },
        { lines: ['Admin', 'An admin manages projects.'] },
      ],
      {
        outline: [
          { title: 'Roles', level: 1, page: 1 },
          { title: 'Reviewer', level: 2, page: 1 },
          { title: 'Admin', level: 2, page: 2 },
        ],
      },
    );

    expect(chunks.map((chunk) => [chunk.locator, chunk.content])).toEqual([
      [
        { kind: 'section', headingPath: ['Roles'], page: 1 },
        'Roles\n\nEvery user has exactly one role.',
      ],
      [
        { kind: 'section', headingPath: ['Roles', 'Reviewer'], page: 1 },
        'Roles > Reviewer\n\nA reviewer approves change requests.',
      ],
      [
        { kind: 'section', headingPath: ['Roles', 'Admin'], page: 2 },
        'Roles > Admin\n\nAn admin manages projects.',
      ],
    ]);
  });

  it('places an outline entry at the top of its page when no line holds its title', async () => {
    const chunks = await chunksOf(
      [{ lines: ['Intro text.'] }, { lines: ['Body of the appendix.'] }],
      { outline: [{ title: 'Appendix', level: 1, page: 2 }] },
    );

    expect(chunks.map((chunk) => chunk.locator)).toEqual([
      { kind: 'page', page: 1 },
      { kind: 'section', headingPath: ['Appendix'], page: 2 },
    ]);
  });

  it('cites pages without a heading path when the file has no structure', async () => {
    const chunks = await chunksOf(
      [
        { lines: ['First page text.'] },
        { lines: [] },
        { lines: ['Third page text.'] },
      ],
      undefined,
      { chunkMaxChars: 200, chunkOverlapChars: 0 },
    );

    expect(chunks).toMatchObject([
      { title: null, locator: { kind: 'page', page: 1 } },
    ]);
    expect(chunks[0].content).toBe('First page text.\n\nThird page text.');
  });

  it('starts a new chunk, and cites its page, when the text no longer fits', async () => {
    const chunks = await chunksOf(
      [
        { lines: ['First page text.'] },
        { lines: [] },
        { lines: ['Third page text.'] },
      ],
      undefined,
      { chunkMaxChars: 20, chunkOverlapChars: 0 },
    );

    expect(chunks.map((chunk) => chunk.locator)).toEqual([
      { kind: 'page', page: 1 },
      { kind: 'page', page: 3 },
    ]);
  });

  it('keeps the text before the first heading apart from the sections', async () => {
    const chunks = await chunksOf([
      {
        lines: [
          'Draft for review.',
          { ...heading('Scope', 16), gap: 12 },
          'Covers the public API.',
        ],
      },
    ]);

    expect(chunks.map((chunk) => chunk.locator)).toEqual([
      { kind: 'page', page: 1 },
      { kind: 'section', headingPath: ['Scope'], page: 1 },
    ]);
  });

  it('drops headers, footers, and page numbers that repeat on most pages', async () => {
    const pages = ['one', 'two', 'three', 'four'].map((word, index) => ({
      header: 'Acme Platform Specification',
      footer: `Page ${index + 1} of 4`,
      lines: [`Unique ${word} paragraph.`],
    }));

    const text = (await chunksOf(pages))
      .map((chunk) => chunk.content)
      .join('\n');

    expect(text).not.toContain('Acme Platform Specification');
    expect(text).not.toContain('Page ');
    expect(text).toContain('Unique one paragraph.');
    expect(text).toContain('Unique four paragraph.');
  });

  it('cites the page a long section starts on for each window', async () => {
    const sentence = 'The reviewer approves the request after checking it.';
    const chunks = await chunksOf(
      [
        { lines: [heading('Review', 16), ...Array(8).fill(sentence)] },
        { lines: Array(8).fill('The admin archives the project afterwards.') },
      ],
      undefined,
      { chunkMaxChars: 200, chunkOverlapChars: 0 },
    );

    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(chunk.locator).toMatchObject({
        kind: 'section',
        headingPath: ['Review'],
      });
      expect(chunk.content.length).toBeLessThanOrEqual(200);
    }
    const pages = chunks.map((chunk) =>
      chunk.locator.kind === 'section' ? chunk.locator.page : undefined,
    );
    expect(pages[0]).toBe(1);
    expect(pages[pages.length - 1]).toBe(2);
    expect(pages).toEqual([...pages].sort());
  });

  it('skips an encrypted PDF', async () => {
    await expect(
      parsePdf(
        buildPdf([{ lines: ['Secret plan.'] }], { encrypted: true }),
        LIMITS,
        CAPS,
      ),
    ).resolves.toEqual({ kind: 'skipped', reason: 'encrypted' });
  });

  it('skips a PDF without a text layer', async () => {
    await expect(
      parsePdf(buildPdf([{ lines: [] }, { lines: [] }]), LIMITS, CAPS),
    ).resolves.toEqual({ kind: 'skipped', reason: 'no-text-layer' });
  });

  it('skips a PDF over the page cap, and reads one at the cap', async () => {
    const pages = [{ lines: ['A'] }, { lines: ['B'] }, { lines: ['C'] }];

    await expect(
      parsePdf(buildPdf(pages), LIMITS, { ...CAPS, maxPages: 2 }),
    ).resolves.toEqual({ kind: 'skipped', reason: 'too-many-pages' });
    await expect(
      parsePdf(buildPdf(pages), LIMITS, { ...CAPS, maxPages: 3 }),
    ).resolves.toMatchObject({ kind: 'chunks' });
  });

  it.each([
    ['text that is not a PDF', new TextEncoder().encode('just some text')],
    ['a truncated PDF', buildPdf([{ lines: ['Roles'] }]).slice(0, 40)],
  ])('rejects %s, so the file fails with parse_failed', async (_, bytes) => {
    await expect(parsePdf(bytes, LIMITS, CAPS)).rejects.toThrow();
  });
});
