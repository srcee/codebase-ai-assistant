import { readXml } from './read-xml';

export interface DocxStyle {
  /** Heading level of the style: 0 for Title, 1 to 9 for headings. */
  level?: number;
  basedOn?: string;
  numId?: string;
  ilvl?: number;
}

export type DocxStyles = ReadonlyMap<string, DocxStyle>;

const HEADING_NAME = /^heading\s?([1-9])$/i;
const MAX_BASED_ON_STEPS = 10;

/** The level a style or its outline level gives: Title is 0, "Heading 1" is 1, an outline level counts from 1. */
export function levelOfName(name: string): number | undefined {
  if (name.toLowerCase() === 'title') return 0;
  const match = HEADING_NAME.exec(name);
  return match ? Number(match[1]) : undefined;
}

/** Heading styles by id and name (the name is localized, the id of a built-in style is not), their outline levels, and list numbering. */
export function readStyles(xml: Uint8Array | undefined): DocxStyles {
  const styles = new Map<string, DocxStyle>();
  if (!xml) return styles;
  let id: string | undefined;
  let style: DocxStyle = {};
  readXml(xml, {
    open: (name, attributes) => {
      if (name === 'style') {
        id = attributes.styleId;
        style = {};
        if (id !== undefined) style.level = levelOfName(id);
      } else if (id === undefined) {
        return;
      } else if (name === 'name') {
        style.level ??= levelOfName(attributes.val ?? '');
      } else if (name === 'basedOn') {
        style.basedOn = attributes.val;
      } else if (name === 'outlineLvl') {
        const outline = Number(attributes.val);
        if (outline >= 0 && outline <= 8) style.level = outline + 1;
      } else if (name === 'numId') {
        style.numId = attributes.val;
      } else if (name === 'ilvl') {
        style.ilvl = Number(attributes.val) || 0;
      }
    },
    close: (name) => {
      if (name === 'style' && id !== undefined) styles.set(id, style);
      if (name === 'style') id = undefined;
    },
  });
  return styles;
}

/** A style's own value, or the nearest one along its `basedOn` chain. */
export function inherited<K extends keyof DocxStyle>(
  styles: DocxStyles,
  styleId: string | undefined,
  key: K,
): DocxStyle[K] | undefined {
  let current = styleId;
  for (
    let step = 0;
    current !== undefined && step < MAX_BASED_ON_STEPS;
    step++
  ) {
    const style = styles.get(current);
    if (style === undefined) return undefined;
    if (style[key] !== undefined) return style[key];
    current = style.basedOn;
  }
  return undefined;
}
