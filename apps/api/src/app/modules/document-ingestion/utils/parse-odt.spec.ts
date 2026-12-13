import {
  buildOdt,
  ODF_NEVER_INDEXED,
  type FixtureOdtBlock,
} from '@codebase-ai/server-testing';
import { zipSync } from 'fflate';
import { parseOdt } from './parse-odt';

const LIMITS = { chunkMaxChars: 2000, chunkOverlapChars: 200 };
const CAPS = {
  maxCells: 1000,
  maxPages: 50,
  maxUncompressedBytes: 1024 * 1024,
};

const chunksOf = (blocks: readonly FixtureOdtBlock[]) => {
  const result = parseOdt(buildOdt(blocks), LIMITS, CAPS);
  if (result.kind !== 'chunks') throw new Error(`Not chunks: ${result.kind}`);
  return result.chunks;
};
const heading = (text: string, level: number) => ({ heading: text, level });

describe('parseOdt', () => {
  it('chunks by headings, with the Title paragraph as the root', () => {
    const chunks = chunksOf([
      { title: 'Requirements' },
      heading('Roles', 1),
      'Every user has exactly one role.',
      heading('Reviewer', 2),
      'A reviewer approves change requests.',
      heading('Billing', 1),
      'Billing text.',
    ]);

    expect(chunks.map((chunk) => [chunk.locator, chunk.content])).toEqual([
      [
        { kind: 'section', headingPath: ['Requirements', 'Roles'] },
        'Requirements > Roles\n\nEvery user has exactly one role.',
      ],
      [
        {
          kind: 'section',
          headingPath: ['Requirements', 'Roles', 'Reviewer'],
        },
        'Requirements > Roles > Reviewer\n\nA reviewer approves change requests.',
      ],
      [
        { kind: 'section', headingPath: ['Requirements', 'Billing'] },
        'Requirements > Billing\n\nBilling text.',
      ],
    ]);
  });

  it('cites paragraph numbers for the text before the first heading', () => {
    const chunks = chunksOf([
      'Draft for review.',
      'Not for release.',
      heading('Scope', 1),
      'Covers the API.',
    ]);

    expect(chunks.map((chunk) => [chunk.title, chunk.locator])).toEqual([
      [null, { kind: 'lines', startLine: 1, endLine: 2 }],
      ['Scope', { kind: 'section', headingPath: ['Scope'] }],
    ]);
  });

  it('writes bulleted and numbered lists as blocks, with nesting', () => {
    const chunks = chunksOf([
      heading('Steps', 1),
      {
        numbered: true,
        list: [
          { text: 'Open the project' },
          { text: 'Check the access', items: ['Read-only', 'Write'] },
          { text: 'Approve' },
        ],
      },
      'Between the lists.',
      { list: [{ text: 'Done' }] },
    ]);

    expect(chunks).toHaveLength(1);
    expect(chunks[0].content).toBe(
      [
        'Steps',
        '',
        '1. Open the project',
        '2. Check the access',
        '  1. Read-only',
        '  2. Write',
        '3. Approve',
        '',
        'Between the lists.',
        '',
        '- Done',
      ].join('\n'),
    );
  });

  it('sends a table to the table chunker, with its header rows on every chunk', () => {
    const chunks = chunksOf([
      heading('Permissions', 1),
      {
        headerRows: 1,
        table: [
          ['Permission', 'Reviewer', 'Admin'],
          ['Approve request', 'yes', 'yes'],
          ['Delete project', 'no', 'yes'],
        ],
      },
    ]).filter((chunk) => chunk.locator.kind === 'table_rows');

    expect(chunks.map((chunk) => chunk.title)).toEqual([
      'Permissions',
      'Permissions > Approve request',
      'Permissions > Delete project',
    ]);
    expect(chunks[0].locator).toMatchObject({
      columns: ['Permission', 'Reviewer', 'Admin'],
      rowStart: 2,
      rowEnd: 3,
    });
  });

  it('keeps spaces, tabs, line breaks, and inserted text, and leaves out the rest', () => {
    const content = chunksOf([heading('Notes', 1), 'noise'])
      .map((chunk) => chunk.content)
      .join('\n');

    expect(content).toBe('Notes\n\nKept text after tab\nafter break inserted');
    for (const marker of Object.values(ODF_NEVER_INDEXED)) {
      expect(content).not.toContain(marker);
    }
  });

  describe('files that cannot be read', () => {
    it('skips a file whose manifest lists encrypted parts', () => {
      expect(
        parseOdt(buildOdt(['text'], { encrypted: true }), LIMITS, CAPS),
      ).toEqual({ kind: 'skipped', reason: 'encrypted' });
    });

    it('skips a file whose parts exceed the uncompressed cap', () => {
      expect(
        parseOdt(buildOdt(['text']), LIMITS, {
          ...CAPS,
          maxUncompressedBytes: 100,
        }),
      ).toEqual({ kind: 'skipped', reason: 'archive-too-large' });
    });

    it.each([
      ['text that is not a package', new TextEncoder().encode('just text')],
      [
        'a zip archive without content',
        zipSync({ mimetype: new Uint8Array(1) }),
      ],
      [
        'content that is not XML',
        zipSync({
          'content.xml': new TextEncoder().encode('<office:text><text:p>'),
        }),
      ],
    ])('rejects %s, so the file fails with parse_failed', (_, bytes) => {
      expect(() => parseOdt(bytes, LIMITS, CAPS)).toThrow();
    });
  });
});
