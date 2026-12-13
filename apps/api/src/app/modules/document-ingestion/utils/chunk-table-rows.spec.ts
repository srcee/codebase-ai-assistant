import { chunkTableRows, type TableInput } from './chunk-table-rows';

const LIMITS = { chunkMaxChars: 2000, chunkOverlapChars: 200 };

const table = (overrides: Partial<TableInput> = {}): TableInput => ({
  title: 'Roles > Permissions',
  tableIndex: 1,
  header: ['Role', 'Approve request', 'Delete project'],
  rows: [
    ['Reviewer', 'yes', 'no'],
    ['Admin', 'yes', 'yes'],
  ],
  firstRowNumber: 2,
  ...overrides,
});

describe('chunkTableRows', () => {
  it('renders every row as Header: value lines under the title', () => {
    const [chunk] = chunkTableRows(table(), LIMITS);
    expect(chunk.content).toBe(
      [
        'Roles > Permissions',
        '',
        'Role: Reviewer',
        'Approve request: yes',
        'Delete project: no',
        '',
        'Role: Admin',
        'Approve request: yes',
        'Delete project: yes',
      ].join('\n'),
    );
    expect(chunk).toMatchObject({
      title: 'Roles > Permissions',
      contentKind: 'table_rows',
      locator: {
        kind: 'table_rows',
        tableIndex: 1,
        rowStart: 2,
        rowEnd: 3,
        columns: ['Role', 'Approve request', 'Delete project'],
      },
    });
    expect(chunk.searchTerms.split(' ')).toEqual(
      expect.arrayContaining(['reviewer', 'approve', 'permissions']),
    );
  });

  it('splits rows across chunks within the limit and repeats the column names in each', () => {
    const rows = Array.from({ length: 30 }, (_, index) => [
      `Role ${index}`,
      'yes',
      'no',
    ]);
    const chunks = chunkTableRows(table({ rows }), {
      chunkMaxChars: 300,
      chunkOverlapChars: 100,
    });

    expect(chunks.length).toBeGreaterThan(1);
    let expectedStart = 2;
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeLessThanOrEqual(300);
      expect(chunk.content.startsWith('Roles > Permissions\n\nRole: ')).toBe(
        true,
      );
      const locator = chunk.locator as { rowStart: number; rowEnd: number };
      expect(locator.rowStart).toBe(expectedStart);
      expectedStart = locator.rowEnd + 1;
    }
    expect(expectedStart).toBe(32);
  });

  it('names empty header cells by position and leaves missing cells empty', () => {
    const [chunk] = chunkTableRows(
      table({ title: null, header: ['Role', ' '], rows: [['Reviewer']] }),
      LIMITS,
    );
    expect(chunk.content).toBe('Role: Reviewer\nColumn 2: ');
    expect(chunk.title).toBeNull();
    expect(chunk.locator).toMatchObject({ columns: ['Role', 'Column 2'] });
  });

  it('produces no chunk for a table without rows', () => {
    expect(chunkTableRows(table({ rows: [] }), LIMITS)).toEqual([]);
  });

  it('uses given row numbers and the sheet name on the locator', () => {
    const [chunk] = chunkTableRows(
      table({ sheet: 'Matrix', rowNumbers: [4, 9] }),
      LIMITS,
    );
    expect(chunk.locator).toMatchObject({
      sheet: 'Matrix',
      rowStart: 4,
      rowEnd: 9,
    });
  });

  it('adds one chunk per entity row only when asked', () => {
    expect(chunkTableRows(table(), LIMITS)).toHaveLength(1);
    const chunks = chunkTableRows(table({ entityRows: true }), LIMITS);
    expect(chunks.map((chunk) => chunk.title)).toEqual([
      'Roles > Permissions',
      'Roles > Permissions > Reviewer',
      'Roles > Permissions > Admin',
    ]);
    expect(chunks[2].content).toBe(
      'Roles > Permissions > Admin\n\nRole: Admin\nApprove request: yes\nDelete project: yes',
    );
  });

  it('does not repeat a row that already has a chunk of its own', () => {
    const chunks = chunkTableRows(table({ entityRows: true }), {
      chunkMaxChars: 80,
      chunkOverlapChars: 0,
    });
    const rowsAlone = chunks.map((chunk) => {
      const locator = chunk.locator as { rowStart: number; rowEnd: number };
      return `${locator.rowStart}-${locator.rowEnd}`;
    });
    expect(new Set(rowsAlone).size).toBe(rowsAlone.length);
  });
});
