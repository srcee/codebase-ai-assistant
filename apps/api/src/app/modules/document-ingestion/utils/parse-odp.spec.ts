import {
  buildOdp,
  ODF_NEVER_INDEXED,
  type FixtureOdpSlide,
} from '@codebase-ai/server-testing';
import { zipSync } from 'fflate';
import { parseOdp } from './parse-odp';

const LIMITS = { chunkMaxChars: 2000, chunkOverlapChars: 200 };
const CAPS = {
  maxCells: 1000,
  maxPages: 50,
  maxUncompressedBytes: 1024 * 1024,
};

const chunksOf = (slides: readonly FixtureOdpSlide[]) => {
  const result = parseOdp(buildOdp(slides), LIMITS, CAPS);
  if (result.kind !== 'chunks') throw new Error(`Not chunks: ${result.kind}`);
  return result.chunks;
};

describe('parseOdp', () => {
  it('makes one group of chunks per slide, titled by the slide, with its notes', () => {
    const chunks = chunksOf([
      {
        title: 'Roles',
        body: ['Every user has one role.', 'Roles are fixed.'],
        notes: 'Say it slowly.\nAsk for questions.',
      },
      { title: 'Reviewer', body: ['Approves requests.'] },
      { body: ['No title.'] },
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
      [{ kind: 'page', page: 3 }, 'No title.'],
    ]);
  });

  it('writes a table as one paragraph per row, and skips a slide without text', () => {
    const chunks = chunksOf([
      { title: 'Empty' },
      {
        title: 'Matrix',
        table: [
          ['Role', 'Approve'],
          ['Admin', 'yes'],
        ],
      },
    ]);

    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({
      locator: { kind: 'section', headingPath: ['Matrix'], page: 2 },
      content: 'Matrix\n\nRole | Approve\n\nAdmin | yes',
    });
  });

  it('leaves out footers, page numbers, and comments', () => {
    const content = chunksOf([
      { title: 'Notes', body: ['Kept.'], footer: true },
    ])
      .map((chunk) => chunk.content)
      .join('\n');

    expect(content).toBe('Notes\n\nKept.');
    expect(content).not.toContain(ODF_NEVER_INDEXED.footer);
    expect(content).not.toContain(ODF_NEVER_INDEXED.comment);
  });

  describe('files that cannot be read', () => {
    const slides = [{ body: ['a'] }, { body: ['b'] }, { body: ['c'] }];

    it('skips a presentation over the slide cap, and reads one at the cap', () => {
      expect(
        parseOdp(buildOdp(slides), LIMITS, { ...CAPS, maxPages: 2 }),
      ).toEqual({ kind: 'skipped', reason: 'too-many-pages' });
      expect(
        parseOdp(buildOdp(slides), LIMITS, { ...CAPS, maxPages: 3 }).kind,
      ).toBe('chunks');
    });

    it('skips a file whose manifest lists encrypted parts', () => {
      expect(
        parseOdp(buildOdp(slides, { encrypted: true }), LIMITS, CAPS),
      ).toEqual({ kind: 'skipped', reason: 'encrypted' });
    });

    it('skips a file whose parts exceed the uncompressed cap', () => {
      expect(
        parseOdp(buildOdp(slides), LIMITS, {
          ...CAPS,
          maxUncompressedBytes: 100,
        }),
      ).toEqual({ kind: 'skipped', reason: 'archive-too-large' });
    });

    it('rejects bytes that are not a package, so the file fails with parse_failed', () => {
      expect(() =>
        parseOdp(new TextEncoder().encode('just text'), LIMITS, CAPS),
      ).toThrow();
      expect(() =>
        parseOdp(zipSync({ mimetype: new Uint8Array(1) }), LIMITS, CAPS),
      ).toThrow();
    });
  });
});
