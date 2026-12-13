import {
  buildOds,
  ODF_NEVER_INDEXED,
  type FixtureOdsSheet,
} from '@codebase-ai/server-testing';
import { zipSync } from 'fflate';
import { parseOds } from './parse-ods';

const LIMITS = { chunkMaxChars: 2000, chunkOverlapChars: 200 };
const CAPS = {
  maxCells: 1000,
  maxPages: 50,
  maxUncompressedBytes: 1024 * 1024,
};

const chunksOf = (sheets: readonly FixtureOdsSheet[]) => {
  const result = parseOds(buildOds(sheets), LIMITS, CAPS);
  if (result.kind !== 'chunks') throw new Error(`Not chunks: ${result.kind}`);
  return result.chunks;
};

describe('parseOds', () => {
  it('makes one table per sheet, with the sheet name as title and locator', () => {
    const chunks = chunksOf([
      {
        name: 'Matrix',
        rows: [
          ['Role', 'Publish release', 'Archive project'],
          ['Reviewer', 'no', 'no'],
          ['Admin', 'yes', 'yes'],
        ],
      },
      {
        name: 'Limits',
        rows: [
          ['Plan', 'Seats'],
          ['Free', 5],
        ],
      },
    ]);

    expect(chunks.map((chunk) => [chunk.title, chunk.locator])).toEqual([
      [
        'Matrix',
        {
          kind: 'table_rows',
          sheet: 'Matrix',
          tableIndex: 1,
          rowStart: 2,
          rowEnd: 3,
          columns: ['Role', 'Publish release', 'Archive project'],
        },
      ],
      ['Matrix > Reviewer', expect.objectContaining({ rowStart: 2 })],
      ['Matrix > Admin', expect.objectContaining({ rowStart: 3 })],
      [
        'Limits',
        expect.objectContaining({
          sheet: 'Limits',
          rowStart: 2,
          columns: ['Plan', 'Seats'],
        }),
      ],
    ]);
    expect(chunks[3].content).toBe('Limits\n\nPlan: Free\nSeats: 5');
  });

  it('numbers rows by their place in the sheet, counting repeated and empty rows', () => {
    const [chunk] = chunksOf([
      {
        name: 'Gaps',
        rows: [
          ['Role', 'Note'],
          { repeat: 1, cells: [null, null] },
          { repeat: 2, cells: ['Admin', 'x'] },
        ],
      },
    ]);

    expect(chunk.locator).toMatchObject({ rowStart: 3, rowEnd: 4 });
    expect(chunk.content).toBe(
      'Gaps\n\nRole: Admin\nNote: x\n\nRole: Admin\nNote: x',
    );
  });

  it('shows the text a cell displays, or its stored value when it shows none', () => {
    const [chunk] = chunksOf([
      {
        name: 'Values',
        rows: [
          ['Kind', 'Value'],
          ['date', { date: '2026-01-02', display: '02/01/26' }],
          ['stored', { value: 3 }],
          ['blank', null],
        ],
      },
    ]);

    expect(chunk.content).toBe(
      'Values\n\nKind: date\nValue: 02/01/26\n\nKind: stored\nValue: 3\n\nKind: blank\nValue: ',
    );
  });

  it('leaves out frames and shapes of the sheet', () => {
    const content = chunksOf([
      {
        name: 'S',
        rows: [
          ['A', 'B'],
          ['1', '2'],
        ],
      },
    ])
      .map((chunk) => chunk.content)
      .join('\n');

    expect(content).not.toContain(ODF_NEVER_INDEXED.frame);
  });

  it('skips a spreadsheet over the cell cap, counting repeated rows', () => {
    const sheets = [
      {
        name: 'S',
        rows: [['A', 'B'], { repeat: 10, cells: ['x', 'y'] }],
      },
    ];

    expect(
      parseOds(buildOds(sheets), LIMITS, { ...CAPS, maxCells: 21 }),
    ).toEqual({ kind: 'skipped', reason: 'too-many-cells' });
    expect(
      parseOds(buildOds(sheets), LIMITS, { ...CAPS, maxCells: 22 }).kind,
    ).toBe('chunks');
  });

  describe('files that cannot be read', () => {
    it('skips a file whose manifest lists encrypted parts', () => {
      expect(
        parseOds(
          buildOds([{ name: 'S', rows: [['a']] }], { encrypted: true }),
          LIMITS,
          CAPS,
        ),
      ).toEqual({ kind: 'skipped', reason: 'encrypted' });
    });

    it('skips a file whose parts exceed the uncompressed cap', () => {
      expect(
        parseOds(buildOds([{ name: 'S', rows: [['a']] }]), LIMITS, {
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
    ])('rejects %s, so the file fails with parse_failed', (_, bytes) => {
      expect(() => parseOds(bytes, LIMITS, CAPS)).toThrow();
    });
  });
});
