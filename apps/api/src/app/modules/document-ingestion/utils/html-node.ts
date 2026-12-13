import type { DefaultTreeAdapterTypes as Dom } from 'parse5';
import {
  HTML_BOILERPLATE_RULES,
  HTML_SKIPPED_TAGS,
  type HtmlBoilerplateRule,
} from '../constants/html-boilerplate';

export type HtmlElement = Dom.Element;
export type HtmlNode = Dom.ChildNode;

export const isElement = (node: HtmlNode): node is HtmlElement =>
  'tagName' in node;

export const isTextNode = (node: HtmlNode): node is Dom.TextNode =>
  node.nodeName === '#text';

export const attributeOf = (
  element: HtmlElement,
  name: string,
): string | undefined =>
  element.attrs.find((attribute) => attribute.name === name)?.value;

const HIDDEN_STYLE =
  /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i;

function matches(element: HtmlElement, rule: HtmlBoilerplateRule): boolean {
  if (rule.tag !== undefined && element.tagName !== rule.tag) return false;
  if (rule.id !== undefined && attributeOf(element, 'id') !== rule.id) {
    return false;
  }
  if (
    rule.className !== undefined &&
    !(attributeOf(element, 'class') ?? '').split(/\s+/).includes(rule.className)
  ) {
    return false;
  }
  if (rule.attribute !== undefined) {
    const [name, value] = rule.attribute;
    if (attributeOf(element, name)?.toLowerCase() !== value) return false;
  }
  return true;
}

/** Skipped tags, elements the page hides, and the page chrome of wiki exports: none of their content is text. */
export function isLeftOut(element: HtmlElement): boolean {
  return (
    HTML_SKIPPED_TAGS.has(element.tagName) ||
    element.attrs.some(
      ({ name, value }) =>
        name === 'hidden' ||
        (name === 'aria-hidden' && value === 'true') ||
        (name === 'style' && HIDDEN_STYLE.test(value)),
    ) ||
    HTML_BOILERPLATE_RULES.some((rule) => matches(element, rule))
  );
}

/** First and last source line of a node, when the parser recorded them. */
export function linesOf(
  node: HtmlNode,
): { startLine: number; endLine: number } | undefined {
  const location = node.sourceCodeLocation;
  return location
    ? { startLine: location.startLine, endLine: location.endLine }
    : undefined;
}
