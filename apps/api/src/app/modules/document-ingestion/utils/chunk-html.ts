import { parse } from 'parse5';
import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { DocumentChunk } from '../types/document-chunk';
import { chunkItems, type ChunkItem } from './chunk-items';
import { headingName } from './heading-path';
import { htmlItems } from './html-to-items';
import { isElement, isTextNode, type HtmlNode } from './html-node';
import { collapseText } from './html-text';

/** Separates the page title from the site name in "Page - Space - Confluence". */
const TITLE_SEPARATOR = /\s+[-–—|]\s+/;

/**
 * Chunks an HTML page by headings, like Markdown. The `<title>` is the root of every heading path, unless
 * the first heading is the title itself (a page title followed by a site name counts), so the title is not
 * repeated. Parsing builds a tree only: nothing is executed or fetched.
 */
export function chunkHtml(text: string, limits: ChunkLimits): DocumentChunk[] {
  const document = parse(text, { sourceCodeLocationInfo: true });
  const items = htmlItems(document);
  const title = titleOf(document.childNodes);
  if (title) {
    const first = items.find((item) => item.kind === 'heading');
    const root = rootHeading(title, first);
    if (root) items.unshift(root);
  }
  return chunkItems(items, limits);
}

function rootHeading(
  title: string,
  first: ChunkItem | undefined,
): ChunkItem | undefined {
  const firstName = first?.kind === 'heading' ? first.name : undefined;
  const lead = title.split(TITLE_SEPARATOR)[0];
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  if (
    firstName !== undefined &&
    (same(firstName, title) || same(firstName, lead))
  ) {
    return undefined;
  }
  return { kind: 'heading', level: 0, name: headingName(title) };
}

function titleOf(nodes: readonly HtmlNode[]): string {
  for (const node of nodes) {
    if (!isElement(node)) continue;
    if (node.tagName === 'title') {
      return collapseText(
        node.childNodes
          .map((child) => (isTextNode(child) ? child.value : ''))
          .join(''),
      );
    }
    if (node.tagName === 'body') continue;
    const found = titleOf(node.childNodes);
    if (found) return found;
  }
  return '';
}
