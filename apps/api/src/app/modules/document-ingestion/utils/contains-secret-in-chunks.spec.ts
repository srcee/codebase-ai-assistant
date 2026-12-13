import { CANARY_SECRET } from '@codebase-ai/shared-testing';
import { toDocumentChunk } from './to-document-chunk';
import { containsSecretInChunks } from './contains-secret-in-chunks';

const chunk = (content: string, contentKind: 'prose' | 'table_rows') =>
  toDocumentChunk({
    title: null,
    contentKind,
    locator: { kind: 'lines', startLine: 1, endLine: 1 },
    content,
  });

describe('containsSecretInChunks', () => {
  it('finds a line-anchored secret in a table cell value', () => {
    const content = `Name: build\nValue: API_TOKEN=${CANARY_SECRET}`;
    expect(containsSecretInChunks([chunk(content, 'table_rows')])).toBe(true);
    // Prose is scanned as written, as a text file would be.
    expect(containsSecretInChunks([chunk(content, 'prose')])).toBe(false);
  });

  it('passes ordinary rows', () => {
    expect(
      containsSecretInChunks([
        chunk('Role: Reviewer\nToken: none', 'table_rows'),
      ]),
    ).toBe(false);
  });
});
