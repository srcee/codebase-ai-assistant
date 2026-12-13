import { zipSync } from 'fflate';
import { buildXlsx } from '@codebase-ai/server-testing';
import type { TableRowsLocator } from '@codebase-ai/contracts';
import { parseXlsx } from './parse-xlsx';

const LIMITS = { chunkMaxChars: 2000, chunkOverlapChars: 200 };
const CAPS = {
  maxCells: 1000,
  maxPages: 100,
  maxUncompressedBytes: 1024 * 1024,
};

const chunksOf = (bytes: Uint8Array, caps = CAPS) => {
  const result = parseXlsx(bytes, LIMITS, caps);
  if (result.kind !== 'chunks')
    throw new Error(`Expected chunks: ${result.kind}`);
  return result.chunks;
};

describe('parseXlsx', () => {
  it('turns each sheet into a table titled by the sheet, with sheet row numbers', () => {
    const chunks = chunksOf(
      buildXlsx([
        {
          name: 'Permissions',
          rows: [
            null,
            ['Role', 'Approve', 'Publish'],
            ['Reviewer', true, false],
            null,
            ['Editor', 'yes', 'no'],
          ],
        },
        { name: 'Empty', rows: [] },
      ]),
    );
    const [group] = chunks;
    expect(group.title).toBe('Permissions');
    expect(group.content).toBe(
      [
        'Permissions',
        '',
        'Role: Reviewer',
        'Approve: TRUE',
        'Publish: FALSE',
        '',
        'Role: Editor',
        'Approve: yes',
        'Publish: no',
      ].join('\n'),
    );
    expect(group.locator).toEqual({
      kind: 'table_rows',
      sheet: 'Permissions',
      tableIndex: 1,
      rowStart: 3,
      rowEnd: 5,
      columns: ['Role', 'Approve', 'Publish'],
    });
  });

  it('adds one chunk per entity row so a single role is found on its own', () => {
    const chunks = chunksOf(
      buildXlsx([
        {
          name: 'Roles',
          rows: [
            ['Role', 'Approve', 'Publish'],
            ['Reviewer', 'yes', 'no'],
            ['Editor', 'yes', 'yes'],
          ],
        },
      ]),
    );
    expect(chunks.map((chunk) => chunk.title)).toEqual([
      'Roles',
      'Roles > Reviewer',
      'Roles > Editor',
    ]);
    expect(chunks[1].content).toBe(
      'Roles > Reviewer\n\nRole: Reviewer\nApprove: yes\nPublish: no',
    );
    expect(chunks[1].locator).toMatchObject({ rowStart: 2, rowEnd: 2 });
  });

  it('formats dates, cached formula values and numbers', () => {
    const [chunk] = chunksOf(
      buildXlsx([
        {
          name: 'Data',
          rows: [
            ['Due', 'Total', 'Ratio', 'Label'],
            [
              { date: 45292 },
              { formula: 'SUM(1,2)', cached: 3 },
              0.1 + 0.2,
              { formula: 'A1&""', cached: 'x' },
            ],
          ],
        },
      ]),
    );
    expect(chunk.content).toBe(
      'Data\n\nDue: 2024-01-01\nTotal: 3\nRatio: 0.3\nLabel: x',
    );
  });

  it('reads the 1904 date system and prefixed sheet XML', () => {
    const [chunk] = chunksOf(
      buildXlsx(
        [
          {
            name: 'Data',
            rows: [
              ['Due', 'Note'],
              [{ date: 0 }, 'start'],
            ],
          },
        ],
        { date1904: true, prefixed: true },
      ),
    );
    expect(chunk.content).toContain('Due: 00:00');
    const [dated] = chunksOf(
      buildXlsx(
        [
          {
            name: 'Data',
            rows: [
              ['Due', 'Note'],
              [{ date: 1 }, 'a'],
            ],
          },
        ],
        {
          date1904: true,
        },
      ),
    );
    expect(dated.content).toContain('Due: 1904-01-02');
  });

  it('marks hidden sheets in the title and keeps the plain name on the locator', () => {
    const [chunk] = chunksOf(
      buildXlsx([
        {
          name: 'Lookup',
          state: 'hidden',
          rows: [
            ['Key', 'Value'],
            ['a', '1'],
          ],
        },
      ]),
    );
    expect(chunk.title).toBe('Lookup (hidden)');
    expect((chunk.locator as TableRowsLocator).sheet).toBe('Lookup');
  });

  it('collapses line breaks inside a cell', () => {
    const [chunk] = chunksOf(
      buildXlsx([
        {
          name: 'S',
          rows: [
            ['Name', 'Note'],
            ['a', 'line one\nline two'],
          ],
        },
      ]),
    );
    expect(chunk.content).toContain('Note: line one line two');
  });

  it('skips a workbook over the cell cap', () => {
    const rows = [
      ['Role', 'Note'],
      ...Array.from({ length: 10 }, (_, n) => [`r${n}`, 'x']),
    ];
    expect(
      parseXlsx(buildXlsx([{ name: 'S', rows }]), LIMITS, {
        ...CAPS,
        maxCells: 21,
      }),
    ).toEqual({ kind: 'skipped', reason: 'too-many-cells' });
    expect(
      parseXlsx(buildXlsx([{ name: 'S', rows }]), LIMITS, {
        ...CAPS,
        maxCells: 22,
      }).kind,
    ).toBe('chunks');
  });

  it('skips a workbook whose parts exceed the uncompressed cap', () => {
    const big = 'x'.repeat(4096);
    expect(
      parseXlsx(
        buildXlsx([
          {
            name: 'S',
            rows: [
              ['A', 'B'],
              [big, big],
            ],
          },
        ]),
        LIMITS,
        {
          ...CAPS,
          maxUncompressedBytes: 2048,
        },
      ),
    ).toEqual({ kind: 'skipped', reason: 'archive-too-large' });
  });

  it('throws on bytes that are not a workbook, so the file fails', () => {
    expect(() =>
      parseXlsx(new TextEncoder().encode('Role,Note\n'), LIMITS, CAPS),
    ).toThrow();
    expect(() =>
      parseXlsx(zipSync({ 'readme.txt': new Uint8Array([1]) }), LIMITS, CAPS),
    ).toThrow();
  });

  it('refuses XML entity declarations instead of expanding them', () => {
    const bytes = zipSync({
      'xl/workbook.xml': new TextEncoder().encode(
        '<!DOCTYPE w [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]><workbook><sheets/>&b;</workbook>',
      ),
    });
    expect(() => parseXlsx(bytes, LIMITS, CAPS)).toThrow();
  });
});
