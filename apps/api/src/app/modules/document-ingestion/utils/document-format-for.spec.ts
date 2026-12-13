import { documentFormatFor } from './document-format-for';

describe('documentFormatFor', () => {
  it.each([
    ['specs/roles.md', 'markdown'],
    ['README.MD', 'markdown'],
    ['guides/setup.markdown', 'markdown'],
    ['notes/glossary.txt', 'text'],
    ['matrix/roles.csv', 'csv'],
    ['export.TSV', 'tsv'],
    ['matrix.xlsx', 'xlsx'],
    ['macros.xlsm', 'xlsx'],
    ['specs/roles.pdf', 'pdf'],
    ['specs/reqs.docx', 'docx'],
    ['specs/macros.DOCM', 'docx'],
    ['specs/template.dotx', 'docx'],
    ['talks/deck.pptx', 'pptx'],
    ['talks/macros.PPTM', 'pptx'],
    ['talks/template.potx', 'pptx'],
    ['docs/notes.odt', 'odt'],
    ['docs/matrix.ODS', 'ods'],
    ['talks/deck.odp', 'odp'],
    ['wiki/Roles.html', 'html'],
    ['wiki/old.HTM', 'html'],
    ['SPEC.PDF', 'pdf'],
    ['old/spec.doc', 'legacy-office'],
    ['old/matrix.xls', 'legacy-office'],
    ['old/deck.ppt', 'legacy-office'],
  ])('maps %s to %s', (path, id) => {
    expect(documentFormatFor(path)?.id).toBe(id);
  });

  it.each(['logo.png', 'Makefile', 'archive.md.zip'])(
    'has no parser for %s',
    (path) => {
      expect(documentFormatFor(path)).toBeUndefined();
    },
  );

  it('parses text formats inline and workbooks in a worker', () => {
    expect(documentFormatFor('a.md')).toMatchObject({
      encoding: 'text',
      mediaType: 'text/markdown',
    });
    expect(documentFormatFor('a.txt')).toMatchObject({
      encoding: 'text',
      mediaType: 'text/plain',
    });
    expect(documentFormatFor('a.csv')).toMatchObject({
      encoding: 'text',
      mediaType: 'text/csv',
    });
    expect(documentFormatFor('a.xlsx')).toMatchObject({ encoding: 'binary' });
    expect(documentFormatFor('a.pdf')).toMatchObject({
      encoding: 'binary',
      mediaType: 'application/pdf',
    });
  });
});
