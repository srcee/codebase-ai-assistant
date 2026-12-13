import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { DocumentChunk } from '../types/document-chunk';
import type { ProseBlock } from '../types/prose-block';
import { headingName, titleOf } from './heading-path';
import { splitProseWindows } from './split-prose-windows';
import { toDocumentChunk } from './to-document-chunk';

export interface Slide {
  /** 1-based position in the presentation. */
  number: number;
  title: string;
  /** Text paragraphs of the slide in reading order; a table row is one paragraph. */
  paragraphs: readonly string[];
  /** Paragraphs of the speaker notes. */
  notes: readonly string[];
}

const NOTES_LABEL = 'Speaker notes:';

/**
 * One group of chunks per slide: a `section` locator with the slide title as heading path and the slide
 * number as `page`, or a `page` locator for a slide without a title. The speaker notes follow the slide text
 * as a block of their own. A slide without text has no chunks; a window never crosses a slide.
 */
export function chunkSlides(
  slides: readonly Slide[],
  limits: ChunkLimits,
): DocumentChunk[] {
  return slides.flatMap((slide) => {
    const blocks: ProseBlock[] = [
      ...slide.paragraphs,
      ...(slide.notes.length > 0
        ? [`${NOTES_LABEL}\n${slide.notes.join('\n')}`]
        : []),
    ].map((text) => ({
      text,
      startLine: slide.number,
      endLine: slide.number,
    }));
    if (blocks.length === 0) return [];

    if (slide.title === '') {
      return splitProseWindows(
        blocks,
        limits.chunkMaxChars,
        limits.chunkOverlapChars,
      ).map((window) =>
        toDocumentChunk({
          title: null,
          contentKind: 'prose',
          locator: { kind: 'page', page: slide.number },
          content: window.text,
        }),
      );
    }
    const headingPath = [headingName(slide.title)];
    const title = titleOf(headingPath, limits.chunkMaxChars);
    const prefix = `${title}\n\n`;
    return splitProseWindows(
      blocks,
      limits.chunkMaxChars - prefix.length,
      limits.chunkOverlapChars,
    ).map((window) =>
      toDocumentChunk({
        title,
        contentKind: 'prose',
        locator: { kind: 'section', headingPath, page: slide.number },
        content: `${prefix}${window.text}`,
      }),
    );
  });
}
