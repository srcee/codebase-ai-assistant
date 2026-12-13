import { containsSecret } from '../../ingestion/utils/contains-secret';
import { decodeUtf8 } from '../../ingestion/utils/decode-utf8';
import { isBinary } from '../../ingestion/utils/is-binary';
import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { DocumentChunk } from '../types/document-chunk';
import type { DocumentFormatId } from '../types/document-format';
import type { ParseCaps } from '../types/parse-caps';
import type { ParseRequest } from '../types/parse-request';
import type { ParseResult } from '../types/parse-result';
import { chunkMarkdown } from './chunk-markdown';
import { chunkHtml } from './chunk-html';
import { chunkPlainText } from './chunk-plain-text';
import { containsSecretInChunks } from './contains-secret-in-chunks';
import { decodeSpreadsheetText } from './decode-spreadsheet-text';
import { hasBinarySignature } from './has-binary-signature';
import { chunkCsv, chunkTsv } from './parse-csv';
import { parseDocx } from './parse-docx';
import { parseOdp } from './parse-odp';
import { parseOds } from './parse-ods';
import { parseOdt } from './parse-odt';
import { parsePdf } from './parse-pdf';
import { parsePptx } from './parse-pptx';
import { parseXlsx } from './parse-xlsx';

type TextChunker = (text: string, limits: ChunkLimits) => DocumentChunk[];

/** Text formats share the binary sniff, the decode, and a secret scan of the whole text before chunking. */
interface TextParser {
  kind: 'text';
  chunk: TextChunker;
  decode: (bytes: Uint8Array) => string | undefined;
}

/**
 * Binary formats check their own container and extract the text themselves; the secret scan then runs
 * over the content of every chunk.
 */
interface BinaryParser {
  kind: 'binary';
  parse: (
    bytes: Uint8Array,
    limits: ChunkLimits,
    caps: ParseCaps,
  ) => ParseResult | Promise<ParseResult>;
}

const text = (
  chunk: TextChunker,
  decode: TextParser['decode'] = decodeUtf8,
): TextParser => ({ kind: 'text', chunk, decode });

const PARSERS: Readonly<Record<DocumentFormatId, TextParser | BinaryParser>> = {
  markdown: text(chunkMarkdown),
  text: text(chunkPlainText),
  html: text(chunkHtml),
  csv: text(chunkCsv, decodeSpreadsheetText),
  tsv: text(chunkTsv, decodeSpreadsheetText),
  xlsx: { kind: 'binary', parse: parseXlsx },
  pdf: { kind: 'binary', parse: parsePdf },
  docx: { kind: 'binary', parse: parseDocx },
  pptx: { kind: 'binary', parse: parsePptx },
  odt: { kind: 'binary', parse: parseOdt },
  ods: { kind: 'binary', parse: parseOds },
  odp: { kind: 'binary', parse: parseOdp },
  'legacy-office': {
    kind: 'binary',
    parse: () => ({ kind: 'skipped', reason: 'legacy-format' }),
  },
};

/** Runs in the API thread or a parse worker; content problems are reported as skips, never thrown. */
export async function parseDocument(
  request: ParseRequest,
): Promise<ParseResult> {
  const { bytes, limits, caps } = request;
  const parser = PARSERS[request.format];
  if (parser.kind === 'binary') {
    const result = await parser.parse(bytes, limits, caps);
    return result.kind === 'chunks' ? unlessSecret(result.chunks) : result;
  }
  if (isBinary(bytes) || hasBinarySignature(bytes)) {
    return { kind: 'skipped', reason: 'binary' };
  }
  const decoded = parser.decode(bytes);
  if (decoded === undefined)
    return { kind: 'skipped', reason: 'invalid-encoding' };
  if (containsSecret(decoded))
    return { kind: 'skipped', reason: 'secret-content' };
  return unlessSecret(parser.chunk(decoded, limits));
}

/** Also catches secrets that only line up with a pattern once a table cell stands on its own line. */
function unlessSecret(chunks: DocumentChunk[]): ParseResult {
  return containsSecretInChunks(chunks)
    ? { kind: 'skipped', reason: 'secret-content' }
    : { kind: 'chunks', chunks };
}
