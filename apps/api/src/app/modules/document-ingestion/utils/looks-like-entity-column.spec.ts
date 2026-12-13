import { looksLikeEntityColumn } from './looks-like-entity-column';

const header = ['Role', 'Approve', 'Publish'];

describe('looksLikeEntityColumn', () => {
  it('accepts unique, short names', () => {
    expect(looksLikeEntityColumn(header, [['Reviewer'], ['Editor']])).toBe(
      true,
    );
  });

  it.each([
    ['narrow tables', ['Role', 'Approve'], [['Reviewer'], ['Editor']]],
    ['a single row', header, [['Reviewer']]],
    ['duplicate keys', header, [['Reviewer'], ['reviewer']]],
    ['empty keys', header, [['Reviewer'], ['']]],
    ['numbers', header, [['1'], ['2']]],
    ['dates', header, [['2024-01-01'], ['2024-01-02']]],
    ['long text', header, [['x'.repeat(101)], ['y']]],
  ])('rejects %s', (_, columns, rows) => {
    expect(looksLikeEntityColumn(columns, rows)).toBe(false);
  });
});
