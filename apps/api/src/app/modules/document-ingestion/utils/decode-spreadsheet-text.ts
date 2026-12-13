import { decodeUtf8 } from '../../ingestion/utils/decode-utf8';

const windows1252 = new TextDecoder('windows-1252');

/**
 * Strict UTF-8 first; otherwise Windows-1252, which Excel uses for "CSV" exports on Windows and which
 * decodes any byte sequence. CRLF and lone CR become LF either way.
 */
export function decodeSpreadsheetText(bytes: Uint8Array): string {
  return decodeUtf8(bytes) ?? windows1252.decode(bytes).replace(/\r\n?/g, '\n');
}
