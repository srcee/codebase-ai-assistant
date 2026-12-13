/** A page-chrome element that is left out of the text. Every field given must match. */
export interface HtmlBoilerplateRule {
  tag?: string;
  id?: string;
  /** One token of the class attribute. */
  className?: string;
  attribute?: readonly [name: string, value: string];
}

/**
 * Navigation, breadcrumbs, sidebars, and footers of wiki exports. The Confluence and Notion rules follow the
 * markup of their HTML exports; a page that uses other markup keeps its chrome as text.
 */
export const HTML_BOILERPLATE_RULES: readonly HtmlBoilerplateRule[] = [
  // Any site
  { tag: 'nav' },
  { tag: 'footer' },
  { attribute: ['role', 'navigation'] },
  { attribute: ['role', 'banner'] },
  { attribute: ['role', 'contentinfo'] },
  { id: 'breadcrumbs' },
  { className: 'breadcrumbs' },
  // Confluence space export
  { id: 'breadcrumb-section' },
  { id: 'footer' },
  { className: 'footer-body' },
  { className: 'page-metadata' },
  { className: 'ia-fixed-sidebar' },
  { className: 'ia-splitter-left' },
  { className: 'acs-side-bar' },
  // Notion export: the table of contents is a <nav>, covered above.
];

/** Elements whose content is never text of the page: code, styles, embedded objects, and form controls. */
export const HTML_SKIPPED_TAGS: ReadonlySet<string> = new Set([
  'head',
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'math',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'canvas',
  'audio',
  'video',
  'map',
  'dialog',
  'button',
  'input',
  'select',
  'textarea',
  'datalist',
]);

/** Elements that continue the text of their parent; every other element starts a new block. */
export const HTML_INLINE_TAGS: ReadonlySet<string> = new Set([
  'a',
  'abbr',
  'b',
  'bdi',
  'bdo',
  'big',
  'cite',
  'code',
  'data',
  'del',
  'dfn',
  'em',
  'font',
  'i',
  'img',
  'ins',
  'kbd',
  'label',
  'mark',
  'q',
  's',
  'samp',
  'small',
  'span',
  'strike',
  'strong',
  'sub',
  'sup',
  'time',
  'tt',
  'u',
  'var',
  'wbr',
]);
