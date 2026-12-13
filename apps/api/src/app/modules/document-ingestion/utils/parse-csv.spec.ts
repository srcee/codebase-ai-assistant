import { chunkCsv, chunkTsv } from './parse-csv';

const LIMITS = { chunkMaxChars: 2000, chunkOverlapChars: 200 };

describe('chunkCsv', () => {
  it('uses the first non-empty record as header and numbers rows by record', () => {
    const [chunk] = chunkCsv(
      '\nRole,Note\nReviewer,"approves, then ""signs"""\n\nEditor,"two\nlines"\n',
      LIMITS,
    );
    expect(chunk.content).toBe(
      'Role: Reviewer\nNote: approves, then "signs"\n\nRole: Editor\nNote: two lines',
    );
    expect(chunk.locator).toEqual({
      kind: 'table_rows',
      tableIndex: 1,
      rowStart: 3,
      rowEnd: 5,
      columns: ['Role', 'Note'],
    });
  });

  it('detects semicolon delimiters, as European Excel exports use', () => {
    const [chunk] = chunkCsv('Role;Amount\nReviewer;1,5\n', LIMITS);
    expect(chunk.content).toBe('Role: Reviewer\nAmount: 1,5');
  });

  it('accepts ragged rows and stray quotes', () => {
    const [chunk] = chunkCsv('A,B,C\n1,2\n3,4,5,6\nsay "hi",x,y\n', LIMITS);
    expect(chunk.content).toContain('A: 1\nB: 2\nC: ');
    expect(chunk.content).toContain('A: say "hi"');
  });

  it('adds entity-row chunks for a permission matrix', () => {
    const chunks = chunkCsv(
      'Role,Approve,Publish\nReviewer,yes,no\nEditor,yes,yes\n',
      LIMITS,
    );
    expect(chunks.map((chunk) => chunk.title)).toEqual([
      null,
      'Reviewer',
      'Editor',
    ]);
  });

  it('produces nothing for a header without rows', () => {
    expect(chunkCsv('Role,Note\n', LIMITS)).toEqual([]);
    expect(chunkCsv('', LIMITS)).toEqual([]);
  });
});

describe('chunkTsv', () => {
  it('always splits on tabs', () => {
    const [chunk] = chunkTsv('Role\tNote\nReviewer\ta;b,c\n', LIMITS);
    expect(chunk.content).toBe('Role: Reviewer\nNote: a;b,c');
  });
});
