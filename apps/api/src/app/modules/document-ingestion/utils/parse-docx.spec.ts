import {
  buildDocx,
  DOCX_NEVER_INDEXED,
  type FixtureDocxBlock,
} from '@codebase-ai/server-testing';
import { zipSync } from 'fflate';
import { parseDocx } from './parse-docx';

const LIMITS = { chunkMaxChars: 2000, chunkOverlapChars: 200 };
const CAPS = {
  maxCells: 1000,
  maxPages: 100,
  maxUncompressedBytes: 1024 * 1024,
};

const chunksOf = (blocks: readonly FixtureDocxBlock[]) => {
  const result = parseDocx(buildDocx(blocks), LIMITS, CAPS);
  if (result.kind !== 'chunks') throw new Error(`Not chunks: ${result.kind}`);
  return result.chunks;
};
const heading = (text: string, style: string) => ({ text, style });

describe('parseDocx', () => {
  it('chunks by heading styles, with the Title as the root and inherited styles as headings', () => {
    const chunks = chunksOf([
      heading('Requirements', 'Title'),
      heading('Roles', 'Heading1'),
      'Every user has exactly one role.',
      heading('Reviewer', 'Heading2'),
      'A reviewer approves change requests.',
      heading('Admin must publish', 'Requirement'),
      'Only admins publish.',
      { text: 'Billing', outline: 0 },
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
        {
          kind: 'section',
          headingPath: ['Requirements', 'Roles', 'Admin must publish'],
        },
        'Requirements > Roles > Admin must publish\n\nOnly admins publish.',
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
      '',
      'Not for release.',
      heading('Scope', 'Heading1'),
      'Covers the API.',
    ]);

    expect(chunks.map((chunk) => [chunk.title, chunk.locator])).toEqual([
      [null, { kind: 'lines', startLine: 1, endLine: 3 }],
      ['Scope', { kind: 'section', headingPath: ['Scope'] }],
    ]);
    expect(chunks[0].content).toBe('Draft for review.\n\nNot for release.');
  });

  it('writes bulleted and numbered lists as one block, with nesting', () => {
    const [chunk] = chunksOf([
      heading('Steps', 'Heading1'),
      { text: 'Open the project', list: { numId: 2 } },
      { text: 'Check the access', list: { numId: 2 } },
      { text: 'Read-only', list: { numId: 2, level: 1 } },
      { text: 'Write', list: { numId: 2, level: 1 } },
      { text: 'Approve', list: { numId: 2 } },
      { text: 'Done', style: 'ListBullet' },
    ]);

    expect(chunk.content).toBe(
      [
        'Steps',
        '',
        '1. Open the project',
        '2. Check the access',
        '  1. Read-only',
        '  2. Write',
        '3. Approve',
        '- Done',
      ].join('\n'),
    );
  });

  describe('tables', () => {
    const tableChunks = (blocks: readonly FixtureDocxBlock[]) =>
      chunksOf(blocks).filter((chunk) => chunk.locator.kind === 'table_rows');

    it('uses the first row as the header and repeats it in every chunk, with one chunk per entity', () => {
      const chunks = tableChunks([
        heading('Permissions', 'Heading1'),
        {
          table: [
            ['Permission', 'Reviewer', 'Admin'],
            ['Approve request', 'yes', 'yes'],
            ['Delete project', 'no', 'yes'],
          ],
        },
      ]);

      expect(chunks.map((chunk) => chunk.title)).toEqual([
        'Permissions',
        'Permissions > Approve request',
        'Permissions > Delete project',
      ]);
      expect(chunks[0]).toMatchObject({
        locator: {
          kind: 'table_rows',
          tableIndex: 1,
          rowStart: 2,
          rowEnd: 3,
          columns: ['Permission', 'Reviewer', 'Admin'],
        },
        content: [
          'Permissions',
          '',
          'Permission: Approve request',
          'Reviewer: yes',
          'Admin: yes',
          '',
          'Permission: Delete project',
          'Reviewer: no',
          'Admin: yes',
        ].join('\n'),
      });
    });

    it('joins repeated header rows, fills spanned columns, and leaves merged cells empty', () => {
      const [chunk] = tableChunks([
        {
          headerRows: 2,
          table: [
            [{ text: 'Access', span: 2 }],
            ['Role', 'Read'],
            [
              { text: 'Admin', merge: 'restart' },
              { text: 'yes', span: 1 },
            ],
            [{ text: 'ignored', merge: 'continue' }, 'no'],
          ],
        },
      ]);

      expect(chunk.locator).toMatchObject({ columns: ['Access Role', 'Read'] });
      expect(chunk.content).toBe(
        'Access Role: Admin\nRead: yes\n\nAccess Role: \nRead: no',
      );
    });

    it('keeps a table of one row as a line of text', () => {
      const chunks = chunksOf([{ table: [['Only', 'header']] }]);

      expect(chunks.map((chunk) => chunk.content)).toEqual(['Only | header']);
    });
  });

  describe('what is left out', () => {
    const blocks: FixtureDocxBlock[] = [
      heading('Notes', 'Heading1'),
      {
        text: [
          'Kept ',
          { text: DOCX_NEVER_INDEXED.deletion, deleted: true },
          { text: 'inserted ', inserted: true },
          { text: DOCX_NEVER_INDEXED.hidden, hidden: true },
          { text: 'link text', field: DOCX_NEVER_INDEXED.fieldCode },
          '\tafter a tab\nand a break',
        ],
        drawing: true,
      },
      heading(DOCX_NEVER_INDEXED.contents, 'TOC1'),
    ];
    const content = chunksOf(blocks)
      .map((chunk) => chunk.content)
      .join('\n');

    it('reads inserted text, field results, tabs, and breaks', () => {
      expect(content).toBe(
        'Notes\n\nKept inserted link text after a tab\nand a break',
      );
    });

    it('never reads deletions, hidden runs, field codes, text boxes, comments, headers, or the table of contents', () => {
      for (const marker of Object.values(DOCX_NEVER_INDEXED)) {
        expect(content).not.toContain(marker);
      }
    });
  });

  describe('files that cannot be read', () => {
    it('skips a document whose parts exceed the uncompressed cap', () => {
      expect(
        parseDocx(buildDocx(['text']), LIMITS, {
          ...CAPS,
          maxUncompressedBytes: 100,
        }),
      ).toEqual({ kind: 'skipped', reason: 'archive-too-large' });
    });

    it('skips a password-protected document, which is an OLE container', () => {
      expect(
        parseDocx(
          Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0]),
          LIMITS,
          CAPS,
        ),
      ).toEqual({ kind: 'skipped', reason: 'encrypted' });
    });

    it.each([
      ['text that is not a package', new TextEncoder().encode('just text')],
      [
        'a zip archive without a document',
        zipSync({ 'a.txt': new Uint8Array(1) }),
      ],
      [
        'a document that is not XML',
        zipSync({
          'word/document.xml': new TextEncoder().encode('<w:body><w:p>'),
        }),
      ],
    ])('rejects %s, so the file fails with parse_failed', (_, bytes) => {
      expect(() => parseDocx(bytes, LIMITS, CAPS)).toThrow();
    });
  });
});
