import { posix } from 'node:path';
import type { ChunkLimits } from '../../ingestion/types/line-range';
import { OLE_SIGNATURE } from '../constants/archive-limits';
import type { ParseCaps } from '../types/parse-caps';
import type { ParseResult } from '../types/parse-result';
import { chunkSlides, type Slide } from './chunk-slides';
import { collapseText } from './html-text';
import { officeDocumentPath, relsPathOf, resolvePart } from './ooxml-package';
import { readSlideShapes } from './pptx-shapes';
import { readXml } from './read-xml';
import { readZipEntries } from './read-zip-entries';

const DEFAULT_PRESENTATION = 'ppt/presentation.xml';
const SLIDE = /\/slide$/;
const NOTES_SLIDE = /\/notesSlide$/;
/** Only the slides, their relationships, and their notes are inflated; media, layouts, masters, and comments never are. */
const WANTED_PART =
  /^(_rels\/\.rels|ppt\/presentation\.xml|ppt\/_rels\/presentation\.xml\.rels|ppt\/slides\/slide\d+\.xml|ppt\/slides\/_rels\/slide\d+\.xml\.rels|ppt\/notesSlides\/notesSlide\d+\.xml)$/i;
const TITLE_PLACEHOLDERS = new Set(['title', 'ctrTitle']);
/** Slide numbers, dates, and footers repeat on every slide. */
const REPEATED_PLACEHOLDERS = new Set(['sldNum', 'dt', 'ftr', 'hdr']);

/**
 * One group of chunks per slide, in presentation order, with the slide title and the speaker notes. The slide
 * number is the `page`. A presentation with more than `caps.maxPages` slides is skipped as `too-many-pages`,
 * a password-protected one as `encrypted`, and one whose parts would inflate past `caps.maxUncompressedBytes`
 * as `archive-too-large`. Macros are never read or run; a file that is not a presentation throws.
 */
export function parsePptx(
  bytes: Uint8Array,
  limits: ChunkLimits,
  caps: ParseCaps,
): ParseResult {
  if (OLE_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    return { kind: 'skipped', reason: 'encrypted' };
  }
  const zip = readZipEntries(
    bytes,
    (name) => WANTED_PART.test(name),
    caps.maxUncompressedBytes,
  );
  if (zip.kind === 'too-large') {
    return { kind: 'skipped', reason: 'archive-too-large' };
  }
  const part = (name: string) => zip.entries.get(name);
  const presentationPath = officeDocumentPath(
    part('_rels/.rels'),
    DEFAULT_PRESENTATION,
  );
  const presentation = part(presentationPath);
  if (!presentation) throw new Error('Presentation part missing');

  const slidePaths = slideOrder(
    presentation,
    part(relsPathOf(presentationPath)),
    posix.dirname(presentationPath),
  );
  if (slidePaths.length > caps.maxPages) {
    return { kind: 'skipped', reason: 'too-many-pages' };
  }
  const slides = slidePaths.map((path, index) =>
    readSlide(index + 1, part(path), part(relsPathOf(path)), part, path),
  );
  return { kind: 'chunks', chunks: chunkSlides(slides, limits) };
}

/** Parts of the slides in the order the presentation lists them. */
function slideOrder(
  presentation: Uint8Array,
  rels: Uint8Array | undefined,
  baseDir: string,
): string[] {
  const targets = relationshipTargets(rels, SLIDE, baseDir);
  const paths: string[] = [];
  readXml(presentation, {
    open: (name, attributes) => {
      // `r:id` arrives as the local name `id`, like the slide's own numeric `id` before it.
      const target =
        name === 'sldId' ? targets.get(attributes.id ?? '') : undefined;
      if (target !== undefined) paths.push(target);
    },
  });
  return paths;
}

function relationshipTargets(
  rels: Uint8Array | undefined,
  type: RegExp,
  baseDir: string,
): Map<string, string> {
  const targets = new Map<string, string>();
  if (!rels) return targets;
  readXml(rels, {
    open: (name, attributes) => {
      if (
        name === 'Relationship' &&
        type.test(attributes.Type ?? '') &&
        attributes.Id &&
        attributes.Target
      ) {
        targets.set(attributes.Id, resolvePart(baseDir, attributes.Target));
      }
    },
  });
  return targets;
}

function readSlide(
  number: number,
  xml: Uint8Array | undefined,
  rels: Uint8Array | undefined,
  part: (name: string) => Uint8Array | undefined,
  path: string,
): Slide {
  if (!xml) return { number, title: '', paragraphs: [], notes: [] };
  const shapes = readSlideShapes(xml);
  const notesPath = [
    ...relationshipTargets(rels, NOTES_SLIDE, posix.dirname(path)).values(),
  ][0];
  const notesXml = notesPath === undefined ? undefined : part(notesPath);
  return {
    number,
    title: collapseText(
      shapes
        .filter((shape) => TITLE_PLACEHOLDERS.has(shape.placeholder ?? ''))
        .flatMap((shape) => shape.paragraphs)
        .join(' '),
    ),
    paragraphs: shapes
      .filter(
        (shape) =>
          !TITLE_PLACEHOLDERS.has(shape.placeholder ?? '') &&
          !REPEATED_PLACEHOLDERS.has(shape.placeholder ?? ''),
      )
      .flatMap((shape) => shape.paragraphs),
    notes: notesXml
      ? readSlideShapes(notesXml)
          .filter((shape) => shape.placeholder === 'body')
          .flatMap((shape) => shape.paragraphs)
      : [],
  };
}
