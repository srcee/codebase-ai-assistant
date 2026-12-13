import type { ChunkItem } from './chunk-items';
import { headingName } from './heading-path';
import { isList, listText } from './html-list';
import {
  isElement,
  isLeftOut,
  isTextNode,
  linesOf,
  type HtmlNode,
} from './html-node';
import { tableItems } from './html-table';
import { collapseText, preformattedText, textOf } from './html-text';
import { HTML_INLINE_TAGS } from '../constants/html-boilerplate';
import { attributeOf } from './html-node';

/** Stands for a `<br>` in the text of a block until the block is written out. */
const LINE_BREAK = '\u0001';
const HEADING = /^h([1-6])$/;

/**
 * Walks an HTML document in order and returns its headings, text blocks, and tables. Blocks keep the source
 * lines they came from. Lists and `<pre>` text stay whole, links keep their text, and scripts, styles,
 * hidden elements, and page chrome (see `HTML_BOILERPLATE_RULES`) are left out. Attributes are never read
 * except `alt`, `colspan`, and the ones that hide an element.
 */
export function htmlItems(document: { childNodes: HtmlNode[] }): ChunkItem[] {
  const items: ChunkItem[] = [];
  let buffer = '';
  let startLine: number | undefined;
  let endLine = 1;

  const flush = () => {
    const lines = buffer
      .split(LINE_BREAK)
      .map(collapseText)
      .filter((line) => line !== '');
    if (lines.length > 0) {
      items.push({
        kind: 'block',
        block: { text: lines.join('\n'), startLine: startLine ?? 1, endLine },
      });
    }
    buffer = '';
    startLine = undefined;
  };

  const addBlock = (text: string, node: HtmlNode) => {
    flush();
    if (text === '') return;
    const lines = linesOf(node) ?? { startLine: 1, endLine: 1 };
    items.push({ kind: 'block', block: { text, ...lines } });
  };

  const visit = (node: HtmlNode) => {
    if (isTextNode(node)) {
      buffer += node.value;
      const lines = node.value.trim() === '' ? undefined : linesOf(node);
      if (lines) {
        startLine ??= lines.startLine;
        endLine = lines.endLine;
      }
      return;
    }
    if (!isElement(node) || isLeftOut(node)) return;

    const level = HEADING.exec(node.tagName)?.[1];
    if (level !== undefined) {
      flush();
      const name = textOf(node);
      if (name) {
        items.push({
          kind: 'heading',
          level: Number(level),
          name: headingName(name),
        });
      }
    } else if (node.tagName === 'table') {
      flush();
      items.push(...tableItems(node));
    } else if (isList(node)) {
      addBlock(listText(node).join('\n'), node);
    } else if (node.tagName === 'pre') {
      addBlock(preformattedText(node), node);
    } else if (node.tagName === 'br') {
      buffer += LINE_BREAK;
    } else if (node.tagName === 'img') {
      buffer += ` ${attributeOf(node, 'alt') ?? ''} `;
    } else if (HTML_INLINE_TAGS.has(node.tagName)) {
      node.childNodes.forEach(visit);
    } else {
      flush();
      node.childNodes.forEach(visit);
      flush();
    }
  };

  document.childNodes.forEach(visit);
  flush();
  return items;
}
