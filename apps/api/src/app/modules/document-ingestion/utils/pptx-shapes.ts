import { collapseText } from './html-text';
import { readXml } from './read-xml';

export interface SlideShape {
  /** The placeholder type (`title`, `body`, `sldNum`, ...), or undefined for an ordinary shape or a table. */
  placeholder?: string;
  paragraphs: string[];
}

/** The fallback copy of alternate content repeats the shapes of its first choice. */
const SKIPPED = 'Fallback';

/**
 * The text of the shapes of a slide or notes part, in drawing order. A table is one shape with a paragraph
 * per row, its cells joined with ` | `. Pictures have no text, and slide parts never hold comments.
 */
export function readSlideShapes(xml: Uint8Array): SlideShape[] {
  const shapes: SlideShape[] = [];
  let shape: SlideShape | undefined;
  let table: { rows: string[]; cells: string[] } | undefined;
  let cell: string[] | undefined;
  let paragraph: string[] | undefined;
  let inText = false;
  let skip = 0;

  readXml(xml, {
    open: (name, attributes) => {
      if (name === SKIPPED) skip++;
      if (skip > 0) return;
      if (name === 'sp') shape = { paragraphs: [] };
      else if (name === 'ph' && shape)
        shape.placeholder = attributes.type ?? 'body';
      else if (name === 'tbl') table = { rows: [], cells: [] };
      else if (name === 'tc') cell = [];
      else if (name === 'p') paragraph = [];
      else if (name === 't') inText = true;
      else if (name === 'br' && paragraph) paragraph.push(' ');
    },
    close: (name) => {
      if (name === SKIPPED) skip--;
      if (skip > 0) return;
      if (name === 't') inText = false;
      else if (name === 'p' && paragraph) {
        const text = collapseText(paragraph.join(''));
        paragraph = undefined;
        if (text === '') return;
        if (cell) cell.push(text);
        else shape?.paragraphs.push(text);
      } else if (name === 'tc' && table && cell) {
        table.cells.push(cell.join(' '));
        cell = undefined;
      } else if (name === 'tr' && table) {
        if (table.cells.some((text) => text !== '')) {
          table.rows.push(table.cells.join(' | '));
        }
        table.cells = [];
      } else if (name === 'tbl' && table) {
        if (table.rows.length > 0) shapes.push({ paragraphs: table.rows });
        table = undefined;
      } else if (name === 'sp' && shape) {
        shapes.push(shape);
        shape = undefined;
      }
    },
    text: (text) => {
      if (inText && paragraph) paragraph.push(text);
    },
  });
  return shapes;
}
