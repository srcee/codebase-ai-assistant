import type { DocumentFormatId } from '../types/document-format';

/** Bump a format's version when its chunk boundaries, content or hashing change; sync re-indexes its files on a mismatch. */
export const DOCUMENT_CHUNKING_VERSIONS: Readonly<
  Record<DocumentFormatId, string>
> = {
  markdown: 'markdown-1',
  text: 'text-1',
  html: 'html-1',
  csv: 'csv-1',
  tsv: 'tsv-1',
  xlsx: 'xlsx-1',
  pdf: 'pdf-1',
  docx: 'docx-1',
  pptx: 'pptx-1',
  odt: 'odt-1',
  ods: 'ods-1',
  odp: 'odp-1',
  'legacy-office': 'legacy-office-1',
};
