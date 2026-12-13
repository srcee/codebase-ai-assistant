import { isElement, isLeftOut, type HtmlElement } from './html-node';
import { textOf } from './html-text';

export const isList = (element: HtmlElement): boolean =>
  element.tagName === 'ul' ||
  element.tagName === 'ol' ||
  element.tagName === 'dl';

const INDENT = '  ';

/**
 * A list as lines: `- item` for bullets, `1. item` for numbered items, a term on its own line with its
 * definition indented below it, and nested lists indented under their item. A list stays one block.
 */
export function listText(list: HtmlElement, depth = 0): string[] {
  const lines: string[] = [];
  const indent = INDENT.repeat(depth);
  let number = 0;
  for (const child of list.childNodes) {
    if (!isElement(child) || isLeftOut(child)) continue;
    if (child.tagName === 'li') {
      number++;
      const text = textOf(child, isList);
      const marker = list.tagName === 'ol' ? `${number}.` : '-';
      if (text) lines.push(`${indent}${marker} ${text}`);
      for (const nested of child.childNodes) {
        if (isElement(nested) && !isLeftOut(nested) && isList(nested)) {
          lines.push(...listText(nested, depth + 1));
        }
      }
    } else if (child.tagName === 'dt' || child.tagName === 'dd') {
      const text = textOf(child);
      if (text) {
        lines.push(`${indent}${child.tagName === 'dd' ? INDENT : ''}${text}`);
      }
    } else if (isList(child)) {
      lines.push(...listText(child, depth + 1));
    }
  }
  return lines;
}
