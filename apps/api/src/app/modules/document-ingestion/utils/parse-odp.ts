import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { ParseCaps } from '../types/parse-caps';
import type { ParseResult } from '../types/parse-result';
import { chunkSlides, type Slide } from './chunk-slides';
import { collapseText } from './html-text';
import { inlineCharacters, ODF_SKIPPED, readOdfContent } from './odf-package';
import { readXml } from './read-xml';

/** Frames that repeat on every slide, or hold no text. */
const SKIPPED_CLASSES = new Set([
  'page-number',
  'date-time',
  'footer',
  'header',
  'graphic',
  'object',
  'chart',
]);

interface Frame {
  class?: string;
  skipped: boolean;
}

/**
 * One group of chunks per slide (`draw:page`), in document order, with the title, the text of the other
 * frames, and the speaker notes; the slide number is the `page`. A presentation with more than
 * `caps.maxPages` slides is skipped as `too-many-pages`. Comments and pictures are left out.
 */
export function parseOdp(
  bytes: Uint8Array,
  limits: ChunkLimits,
  caps: ParseCaps,
): ParseResult {
  const content = readOdfContent(bytes, caps.maxUncompressedBytes);
  if (content.kind === 'skipped') return content;

  const slides: Slide[] = [];
  let slide:
    | { title: string[]; paragraphs: string[]; notes: string[] }
    | undefined;
  const frames: Frame[] = [];
  let paragraph: string[] | undefined;
  let cell: string[] | undefined;
  let row: string[] | undefined;
  let inNotes = false;
  let skip = 0;

  readXml(content.xml, {
    open: (name, attributes) => {
      if (ODF_SKIPPED.has(name)) {
        skip++;
        return;
      }
      if (name === 'frame') {
        const frameClass = attributes.class;
        const skipped = SKIPPED_CLASSES.has(frameClass ?? '');
        frames.push({ class: frameClass, skipped });
        if (skipped) skip++;
        return;
      }
      if (skip > 0) return;
      if (name === 'page') {
        slide = { title: [], paragraphs: [], notes: [] };
      } else if (name === 'notes') inNotes = true;
      else if ((name === 'p' || name === 'h') && slide) paragraph = [];
      else if (paragraph) {
        const characters = inlineCharacters(name, attributes);
        if (characters !== undefined) paragraph.push(characters);
      } else if (name === 'table-row') row = [];
      else if (name === 'table-cell' || name === 'covered-table-cell')
        cell = [];
    },
    close: (name) => {
      if (ODF_SKIPPED.has(name)) {
        skip--;
        return;
      }
      if (name === 'frame') {
        if (frames.pop()?.skipped) skip--;
        return;
      }
      if (skip > 0) return;
      if (name === 'notes') inNotes = false;
      else if ((name === 'p' || name === 'h') && paragraph) {
        const text = collapseText(paragraph.join(''));
        paragraph = undefined;
        if (text === '') return;
        const frame = frames[frames.length - 1];
        if (cell) cell.push(text);
        else if (inNotes) slide?.notes.push(text);
        else if (frame?.class === 'title') slide?.title.push(text);
        else slide?.paragraphs.push(text);
      } else if (name === 'table-cell' || name === 'covered-table-cell') {
        row?.push((cell ?? []).join(' '));
        cell = undefined;
      } else if (name === 'table-row' && row) {
        if (row.some((text) => text !== ''))
          slide?.paragraphs.push(row.join(' | '));
        row = undefined;
      } else if (name === 'page' && slide) {
        slides.push({
          number: slides.length + 1,
          title: collapseText(slide.title.join(' ')),
          paragraphs: slide.paragraphs,
          notes: slide.notes,
        });
        slide = undefined;
      }
    },
    text: (text) => {
      if (skip === 0) paragraph?.push(text);
    },
  });
  if (slides.length > caps.maxPages) {
    return { kind: 'skipped', reason: 'too-many-pages' };
  }
  return { kind: 'chunks', chunks: chunkSlides(slides, limits) };
}
