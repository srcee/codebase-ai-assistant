import type { DocumentFormat } from '../types/document-format';

/** Formats a document collection indexes; files with any other extension are skipped as unsupported-extension. */
export const DOCUMENT_FORMATS: readonly DocumentFormat[] = [
  {
    id: 'markdown',
    extensions: ['.md', '.markdown'],
    mediaType: 'text/markdown',
    encoding: 'text',
  },
  {
    id: 'text',
    extensions: ['.txt'],
    mediaType: 'text/plain',
    encoding: 'text',
  },
  {
    id: 'html',
    extensions: ['.html', '.htm'],
    mediaType: 'text/html',
    encoding: 'text',
  },
  {
    id: 'csv',
    extensions: ['.csv'],
    mediaType: 'text/csv',
    encoding: 'text',
  },
  {
    id: 'tsv',
    extensions: ['.tsv'],
    mediaType: 'text/tab-separated-values',
    encoding: 'text',
  },
  {
    id: 'xlsx',
    // Macro-enabled workbooks are read like any other; macros are never run.
    extensions: ['.xlsx', '.xlsm'],
    mediaType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    encoding: 'binary',
  },
  {
    id: 'pdf',
    extensions: ['.pdf'],
    mediaType: 'application/pdf',
    encoding: 'binary',
  },
  {
    id: 'docx',
    // Macro-enabled documents and templates are read like any other; macros are never run.
    extensions: ['.docx', '.docm', '.dotx'],
    mediaType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    encoding: 'binary',
  },
  {
    id: 'pptx',
    // Macro-enabled presentations and templates are read like any other; macros are never run.
    extensions: ['.pptx', '.pptm', '.potx'],
    mediaType:
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    encoding: 'binary',
  },
  {
    id: 'odt',
    extensions: ['.odt'],
    mediaType: 'application/vnd.oasis.opendocument.text',
    encoding: 'binary',
  },
  {
    id: 'ods',
    extensions: ['.ods'],
    mediaType: 'application/vnd.oasis.opendocument.spreadsheet',
    encoding: 'binary',
  },
  {
    id: 'odp',
    extensions: ['.odp'],
    mediaType: 'application/vnd.oasis.opendocument.presentation',
    encoding: 'binary',
  },
  {
    // Pre-2007 binary Office files are recognized only to skip them as legacy-format, not unsupported-extension.
    id: 'legacy-office',
    extensions: ['.doc', '.xls', '.ppt'],
    mediaType: 'application/octet-stream',
    encoding: 'binary',
  },
];
