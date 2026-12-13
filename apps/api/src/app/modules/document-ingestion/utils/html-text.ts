import { HTML_INLINE_TAGS } from '../constants/html-boilerplate';
import {
  attributeOf,
  isElement,
  isLeftOut,
  isTextNode,
  type HtmlElement,
  type HtmlNode,
} from './html-node';

/** Collapses whitespace runs, including the non-breaking space, to one space; zero-width characters go. */
export const collapseText = (text: string): string =>
  text
    .replace(/[\u200b\u2060\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * The visible text of a node on one line: link text stays, images contribute their alt text, and block
 * elements are separated by a space. `exclude` leaves out descendants, such as the nested lists of an item.
 */
export function textOf(
  node: HtmlNode,
  exclude?: (element: HtmlElement) => boolean,
): string {
  const parts: string[] = [];
  const visit = (current: HtmlNode) => {
    if (isTextNode(current)) {
      parts.push(current.value);
    } else if (
      isElement(current) &&
      !isLeftOut(current) &&
      !exclude?.(current)
    ) {
      if (current.tagName === 'img') {
        parts.push(` ${attributeOf(current, 'alt') ?? ''} `);
        return;
      }
      const isBlock =
        current.tagName === 'br' || !HTML_INLINE_TAGS.has(current.tagName);
      if (isBlock) parts.push(' ');
      current.childNodes.forEach(visit);
      if (isBlock) parts.push(' ');
    }
  };
  visit(node);
  return collapseText(parts.join(''));
}

/** The text of a `<pre>`, with its line breaks and indentation. */
export function preformattedText(element: HtmlElement): string {
  const parts: string[] = [];
  const visit = (current: HtmlNode) => {
    if (isTextNode(current)) {
      parts.push(current.value);
    } else if (isElement(current) && !isLeftOut(current)) {
      if (current.tagName === 'br') parts.push('\n');
      current.childNodes.forEach(visit);
    }
  };
  element.childNodes.forEach(visit);
  return parts
    .join('')
    .replace(/[\u200b\u2060\ufeff]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/^\n+/, '')
    .trimEnd();
}
