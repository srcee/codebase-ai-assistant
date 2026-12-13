import {
  buildPptx,
  PPTX_NEVER_INDEXED,
  type FixturePptxSlide,
} from '@codebase-ai/server-testing';
import { zipSync } from 'fflate';
import { parsePptx } from './parse-pptx';

const LIMITS = { chunkMaxChars: 2000, chunkOverlapChars: 200 };
const CAPS = {
  maxCells: 1000,
  maxPages: 50,
  maxUncompressedBytes: 1024 * 1024,
};

const chunksOf = (
  slides: readonly FixturePptxSlide[],
  options?: Parameters<typeof buildPptx>[1],
  limits = LIMITS,
) => {
  const result = parsePptx(buildPptx(slides, options), limits, CAPS);
  if (result.kind !== 'chunks') throw new Error(`Not chunks: ${result.kind}`);
  return result.chunks;
};

describe('parsePptx', () => {
  it('makes one group of chunks per slide, titled by the slide and citing its number', () => {
    const chunks = chunksOf([
      {
        title: 'Roles',
        body: ['Every user has one role.', 'Roles are fixed.'],
        notes: 'Say it slowly.\nAsk for questions.',
      },
      { title: 'Reviewer', body: ['Approves requests.'] },
    ]);

    expect(chunks.map((chunk) => [chunk.locator, chunk.content])).toEqual([
      [
        { kind: 'section', headingPath: ['Roles'], page: 1 },
        'Roles\n\nEvery user has one role.\n\nRoles are fixed.\n\nSpeaker notes:\nSay it slowly.\nAsk for questions.',
      ],
      [
        { kind: 'section', headingPath: ['Reviewer'], page: 2 },
        'Reviewer\n\nApproves requests.',
      ],
    ]);
  });

  it('cites a slide without a title by its number alone, and skips a slide without text', () => {
    const chunks = chunksOf([
      { body: ['No title here.'] },
      { title: '   ' },
      { body: ['Third.'] },
    ]);

    expect(chunks.map((chunk) => [chunk.title, chunk.locator])).toEqual([
      [null, { kind: 'page', page: 1 }],
      [null, { kind: 'page', page: 3 }],
    ]);
  });

  it('writes a table as one paragraph per row with the cells joined', () => {
    const [chunk] = chunksOf([
      {
        title: 'Matrix',
        table: [
          ['Role', 'Approve'],
          ['Admin', 'yes'],
        ],
      },
    ]);

    expect(chunk.content).toBe('Matrix\n\nRole | Approve\n\nAdmin | yes');
  });

  it('follows the order the presentation lists, not the order of the files', () => {
    const chunks = chunksOf(
      [
        { title: 'File one', body: ['a'] },
        { title: 'File two', body: ['b'] },
      ],
      { order: [1, 0] },
    );

    expect(chunks.map((chunk) => [chunk.title, chunk.locator])).toEqual([
      ['File two', { kind: 'section', headingPath: ['File two'], page: 1 }],
      ['File one', { kind: 'section', headingPath: ['File one'], page: 2 }],
    ]);
  });

  it('never crosses a slide, even when a window has room', () => {
    const chunks = chunksOf(
      [
        { title: 'A', body: ['one'] },
        { title: 'B', body: ['two'] },
      ],
      undefined,
      { chunkMaxChars: 2000, chunkOverlapChars: 0 },
    );

    expect(chunks).toHaveLength(2);
  });

  it('reads the first choice of alternate content and leaves out footers, slide numbers, fallbacks, and comments', () => {
    const content = chunksOf([
      {
        title: 'Notes',
        body: ['Kept.'],
        alternate: 'Alternate kept.',
        footer: true,
      },
    ])
      .map((chunk) => chunk.content)
      .join('\n');

    expect(content).toBe('Notes\n\nKept.\n\nAlternate kept.');
    for (const marker of Object.values(PPTX_NEVER_INDEXED)) {
      expect(content).not.toContain(marker);
    }
  });

  describe('files that cannot be read', () => {
    const slides = [{ body: ['a'] }, { body: ['b'] }, { body: ['c'] }];

    it('skips a presentation over the slide cap, and reads one at the cap', () => {
      expect(
        parsePptx(buildPptx(slides), LIMITS, { ...CAPS, maxPages: 2 }),
      ).toEqual({ kind: 'skipped', reason: 'too-many-pages' });
      expect(
        parsePptx(buildPptx(slides), LIMITS, { ...CAPS, maxPages: 3 }).kind,
      ).toBe('chunks');
    });

    it('skips a presentation whose parts exceed the uncompressed cap', () => {
      expect(
        parsePptx(buildPptx(slides), LIMITS, {
          ...CAPS,
          maxUncompressedBytes: 100,
        }),
      ).toEqual({ kind: 'skipped', reason: 'archive-too-large' });
    });

    it('skips a password-protected presentation, which is an OLE container', () => {
      expect(
        parsePptx(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0]), LIMITS, CAPS),
      ).toEqual({ kind: 'skipped', reason: 'encrypted' });
    });

    it.each([
      ['text that is not a package', new TextEncoder().encode('just text')],
      [
        'a zip archive without a presentation',
        zipSync({ 'a.txt': new Uint8Array(1) }),
      ],
      [
        'a slide that is not XML',
        zipSync({
          'ppt/presentation.xml': new TextEncoder().encode(
            '<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="1" r:id="rId1"/></p:sldIdLst></p:presentation>',
          ),
          'ppt/_rels/presentation.xml.rels': new TextEncoder().encode(
            '<Relationships><Relationship Id="rId1" Type="x/slide" Target="slides/slide1.xml"/></Relationships>',
          ),
          'ppt/slides/slide1.xml': new TextEncoder().encode('<p:sld><p:sp>'),
        }),
      ],
    ])('rejects %s, so the file fails with parse_failed', (_, bytes) => {
      expect(() => parsePptx(bytes, LIMITS, CAPS)).toThrow();
    });

    it('leaves out a slide whose part is missing', () => {
      const [first] = [
        zipSync({
          'ppt/presentation.xml': new TextEncoder().encode(
            '<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="1" r:id="rId1"/></p:sldIdLst></p:presentation>',
          ),
          'ppt/_rels/presentation.xml.rels': new TextEncoder().encode(
            '<Relationships><Relationship Id="rId1" Type="x/slide" Target="slides/slide1.xml"/></Relationships>',
          ),
        }),
      ];

      expect(parsePptx(first, LIMITS, CAPS)).toEqual({
        kind: 'chunks',
        chunks: [],
      });
    });
  });
});
