import { zipSync } from 'fflate';

/** Strings that sit where a presentation parser must not read; none may reach a chunk. */
export const PPTX_NEVER_INDEXED = {
  fallback: 'fallback-only-marker',
  comment: 'comment-only-marker',
  footer: 'footer-only-marker',
} as const;

export interface FixturePptxSlide {
  title?: string;
  /** Paragraphs of the body placeholder. */
  body?: readonly string[];
  table?: readonly (readonly string[])[];
  notes?: string;
  /** Adds a footer and a slide-number placeholder, which repeat on every slide. */
  footer?: boolean;
  /** Adds a shape in alternate content, with a fallback copy that is not text of the slide. */
  alternate?: string;
}

const encode = (text: string) => new TextEncoder().encode(text);
const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';

const paragraph = (text: string) =>
  `<a:p><a:r><a:rPr lang="en-US"/><a:t>${escape(text)}</a:t></a:r></a:p>`;

const shape = (
  id: number,
  placeholder: string,
  paragraphs: readonly string[],
) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr/><p:nvPr>${placeholder}</p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${paragraphs.map(paragraph).join('')}</p:txBody></p:sp>`;

const tableFrame = (rows: readonly (readonly string[])[]) =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="20" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><a:graphic><a:graphicData><a:tbl><a:tblPr/>${rows
    .map(
      (row) =>
        `<a:tr h="100">${row
          .map(
            (cell) =>
              `<a:tc><a:txBody><a:bodyPr/>${paragraph(cell)}</a:txBody></a:tc>`,
          )
          .join('')}</a:tr>`,
    )
    .join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;

function slideXml(slide: FixturePptxSlide): string {
  const shapes = [
    slide.title === undefined
      ? ''
      : shape(2, '<p:ph type="title"/>', [slide.title]),
    slide.body === undefined ? '' : shape(3, '<p:ph idx="1"/>', slide.body),
    slide.table === undefined ? '' : tableFrame(slide.table),
    slide.alternate === undefined
      ? ''
      : `<mc:AlternateContent><mc:Choice Requires="p14">${shape(5, '', [slide.alternate])}</mc:Choice><mc:Fallback>${shape(6, '', [PPTX_NEVER_INDEXED.fallback])}</mc:Fallback></mc:AlternateContent>`,
    slide.footer
      ? shape(7, '<p:ph type="ftr"/>', [PPTX_NEVER_INDEXED.footer]) +
        shape(8, '<p:ph type="sldNum"/>', ['9'])
      : '',
  ].join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}" xmlns:mc="${MC}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes}</p:spTree></p:cSld></p:sld>`;
}

const notesXml = (notes: string) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:notes xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shape(2, '<p:ph type="sldImg"/>', [])}${shape(3, '<p:ph type="body" idx="1"/>', notes.split('\n'))}</p:spTree></p:cSld></p:notes>`;

const relationships = (items: readonly string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.join('')}</Relationships>`;

/**
 * Builds a PowerPoint package laid out like PowerPoint's own output. Slide files are numbered by their
 * position in `slides`; `order` lists the slides in presentation order (indexes into `slides`), and the
 * relationship ids do not follow the file numbers. A comments part holds text the parser must not read.
 */
export function buildPptx(
  slides: readonly FixturePptxSlide[],
  options: { order?: readonly number[] } = {},
): Uint8Array {
  const order = options.order ?? slides.map((_, index) => index);
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': encode(
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
    ),
    '_rels/.rels': encode(
      relationships([
        `<Relationship Id="rId1" Type="${R}/officeDocument" Target="ppt/presentation.xml"/>`,
      ]),
    ),
    'ppt/presentation.xml': encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"><p:sldIdLst>${order
        .map(
          (slideIndex, position) =>
            `<p:sldId id="${256 + position}" r:id="rId${slideIndex + 10}"/>`,
        )
        .join('')}</p:sldIdLst></p:presentation>`,
    ),
    'ppt/_rels/presentation.xml.rels': encode(
      relationships(
        slides.map(
          (_, index) =>
            `<Relationship Id="rId${index + 10}" Type="${R}/slide" Target="slides/slide${index + 1}.xml"/>`,
        ),
      ),
    ),
    'ppt/comments/comment1.xml': encode(
      `<p:cmLst xmlns:p="${P}"><p:cm><p:text>${PPTX_NEVER_INDEXED.comment}</p:text></p:cm></p:cmLst>`,
    ),
  };
  slides.forEach((slide, index) => {
    const number = index + 1;
    files[`ppt/slides/slide${number}.xml`] = encode(slideXml(slide));
    if (slide.notes !== undefined) {
      files[`ppt/slides/_rels/slide${number}.xml.rels`] = encode(
        relationships([
          `<Relationship Id="rId1" Type="${R}/notesSlide" Target="../notesSlides/notesSlide${number}.xml"/>`,
        ]),
      );
      files[`ppt/notesSlides/notesSlide${number}.xml`] = encode(
        notesXml(slide.notes),
      );
    }
  });
  return zipSync(files);
}
