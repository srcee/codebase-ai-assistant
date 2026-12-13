import { CANARY_SECRET } from '@codebase-ai/shared-testing';
import { buildDocx, buildPdf } from '@codebase-ai/server-testing';
import { zipSync } from 'fflate';
import type { DocumentFormatId } from '../types/document-format';
import { parseDocument } from './parse-document';

const LIMITS = { chunkMaxChars: 2000, chunkOverlapChars: 200 };
const CAPS = {
  maxCells: 1000,
  maxPages: 100,
  maxUncompressedBytes: 1024 * 1024,
};
const encode = (text: string) => new TextEncoder().encode(text);
const parse = (format: DocumentFormatId, bytes: Uint8Array) =>
  parseDocument({ format, bytes, limits: LIMITS, caps: CAPS });

/** The smallest workbook the XLSX parser reads: one sheet with inline strings. */
const workbook = (cells: string) =>
  zipSync({
    'xl/workbook.xml': encode(
      '<workbook xmlns:r="r"><sheets><sheet name="Roles" r:id="rId1"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': encode(
      '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    ),
    'xl/worksheets/sheet1.xml': encode(
      `<worksheet><sheetData>${cells}</sheetData></worksheet>`,
    ),
  });
const inline = (reference: string, text: string) =>
  `<c r="${reference}" t="inlineStr"><is><t>${text}</t></is></c>`;

describe('parseDocument', () => {
  it('chunks Markdown and plain text by their format', async () => {
    await expect(
      parse('markdown', encode('# Roles\n\nReviewers approve.\n')),
    ).resolves.toMatchObject({
      kind: 'chunks',
      chunks: [{ locator: { kind: 'section', headingPath: ['Roles'] } }],
    });
    await expect(
      parse('text', encode('# Roles\n\nReviewers approve.\n')),
    ).resolves.toMatchObject({
      kind: 'chunks',
      chunks: [{ locator: { kind: 'lines', startLine: 1, endLine: 3 } }],
    });
  });

  it('normalizes a BOM and CRLF line endings', async () => {
    await expect(
      parse('text', encode('\uFEFFfirst\r\nsecond\r\n')),
    ).resolves.toMatchObject({
      kind: 'chunks',
      chunks: [{ content: 'first\nsecond' }],
    });
  });

  it.each([
    ['a NUL byte', Uint8Array.from([0x41, 0x00, 0x42])],
    ['a PDF signature', encode('%PDF-1.7\nnot really text')],
  ])('skips a text file with %s as binary', async (_, bytes) => {
    await expect(parse('markdown', bytes)).resolves.toEqual({
      kind: 'skipped',
      reason: 'binary',
    });
  });

  it('skips invalid UTF-8 and secret-looking content without returning text', async () => {
    await expect(parse('text', Uint8Array.from([0xc3, 0x28]))).resolves.toEqual(
      { kind: 'skipped', reason: 'invalid-encoding' },
    );
    await expect(
      parse('markdown', encode(`# Setup\n\nTOKEN=${CANARY_SECRET}\n`)),
    ).resolves.toEqual({ kind: 'skipped', reason: 'secret-content' });
  });

  it('reads CSV and TSV as tables, falling back to Windows-1252 for CSV', async () => {
    await expect(
      parse(
        'csv',
        Uint8Array.from([...encode('Role,Note\nReviewer,caf'), 0xe9]),
      ),
    ).resolves.toMatchObject({
      kind: 'chunks',
      chunks: [{ content: 'Role: Reviewer\nNote: café' }],
    });
    await expect(
      parse('tsv', encode('Role\tNote\nReviewer\ta, b\n')),
    ).resolves.toMatchObject({
      kind: 'chunks',
      chunks: [{ content: 'Role: Reviewer\nNote: a, b' }],
    });
  });

  it('parses a workbook and still scans its text for secrets', async () => {
    const row = (n: number, a: string, b: string) =>
      `<row r="${n}">${inline(`A${n}`, a)}${inline(`B${n}`, b)}</row>`;
    await expect(
      parse(
        'xlsx',
        workbook(row(1, 'Role', 'Note') + row(2, 'Reviewer', 'ok')),
      ),
    ).resolves.toMatchObject({
      kind: 'chunks',
      chunks: [{ locator: { kind: 'table_rows', sheet: 'Roles' } }],
    });
    await expect(
      parse(
        'xlsx',
        workbook(
          row(1, 'Name', 'Value') + row(2, 'token', `TOKEN=${CANARY_SECRET}`),
        ),
      ),
    ).resolves.toEqual({ kind: 'skipped', reason: 'secret-content' });
    // The raw line starts with the key cell, so only the per-cell scan sees `TOKEN=` at a line start.
    await expect(
      parse('csv', encode(`Name,Value\nbuild,API_TOKEN=${CANARY_SECRET}\n`)),
    ).resolves.toEqual({ kind: 'skipped', reason: 'secret-content' });
  });

  it('parses HTML by its headings and scans the text of the page for secrets', async () => {
    await expect(
      parse('html', encode('<h1>Roles</h1><p>Reviewers approve.</p>')),
    ).resolves.toMatchObject({
      kind: 'chunks',
      chunks: [{ locator: { kind: 'section', headingPath: ['Roles'] } }],
    });
    await expect(
      parse('html', encode(`<h1>Setup</h1><p>TOKEN=${CANARY_SECRET}</p>`)),
    ).resolves.toEqual({ kind: 'skipped', reason: 'secret-content' });
    await expect(
      parse('html', encode(`<h1>Setup</h1>\nTOKEN=${CANARY_SECRET}\n`)),
    ).resolves.toEqual({ kind: 'skipped', reason: 'secret-content' });
  });

  it('parses a Word document by its headings and scans its text for secrets', async () => {
    await expect(
      parse(
        'docx',
        buildDocx([{ text: 'Roles', style: 'Heading1' }, 'Reviewers approve.']),
      ),
    ).resolves.toMatchObject({
      kind: 'chunks',
      chunks: [{ locator: { kind: 'section', headingPath: ['Roles'] } }],
    });
    await expect(
      parse('docx', buildDocx([`TOKEN=${CANARY_SECRET}`])),
    ).resolves.toEqual({ kind: 'skipped', reason: 'secret-content' });
  });

  it('parses a PDF and still scans its text for secrets', async () => {
    await expect(
      parse('pdf', buildPdf([{ lines: ['Reviewers approve requests.'] }])),
    ).resolves.toMatchObject({
      kind: 'chunks',
      chunks: [{ locator: { kind: 'page', page: 1 } }],
    });
    await expect(
      parse('pdf', buildPdf([{ lines: [`TOKEN=${CANARY_SECRET}`] }])),
    ).resolves.toEqual({ kind: 'skipped', reason: 'secret-content' });
  });

  it('skips legacy Office files whatever their bytes', async () => {
    await expect(
      parse('legacy-office', Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0])),
    ).resolves.toEqual({ kind: 'skipped', reason: 'legacy-format' });
  });
});
