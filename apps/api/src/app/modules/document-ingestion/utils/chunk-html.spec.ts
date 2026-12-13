import {
  CONFLUENCE_PAGE_HTML,
  HTML_NEVER_INDEXED,
  NOTION_PAGE_HTML,
} from '@codebase-ai/server-testing';
import { chunkHtml } from './chunk-html';

const LIMITS = { chunkMaxChars: 2000, chunkOverlapChars: 200 };
const chunks = (html: string, limits = LIMITS) => chunkHtml(html, limits);
const page = (body: string, head = '') =>
  `<!DOCTYPE html>\n<html><head>${head}</head><body>${body}</body></html>`;
const summary = (html: string) =>
  chunks(html).map((chunk) => [chunk.title, chunk.locator.kind]);

describe('chunkHtml', () => {
  describe('Confluence export', () => {
    const result = chunks(CONFLUENCE_PAGE_HTML);
    const allText = result.map((chunk) => chunk.content).join('\n');

    it('gives each heading a section, with the page title as the root only when no heading repeats it', () => {
      expect(
        result.map((chunk) => [
          chunk.title,
          chunk.contentKind,
          chunk.locator.kind,
        ]),
      ).toEqual([
        ['Roles', 'prose', 'section'],
        ['Roles > Reviewer', 'prose', 'section'],
        ['Roles > Permission matrix', 'table_rows', 'table_rows'],
        [
          'Roles > Permission matrix > Approve request',
          'table_rows',
          'table_rows',
        ],
        [
          'Roles > Permission matrix > Delete project',
          'table_rows',
          'table_rows',
        ],
        ['Roles > Permission matrix', 'prose', 'section'],
      ]);
      expect(result[0].locator).toEqual({
        kind: 'section',
        headingPath: ['Roles'],
      });
    });

    it('keeps link text, lists, and preformatted text whole', () => {
      expect(result[0].content).toBe(
        'Roles\n\nEvery user has exactly one role. See Permissions.',
      );
      expect(result[1].content).toBe(
        [
          'Roles > Reviewer',
          '',
          'A reviewer approves or rejects change requests.',
          '',
          '- Approve requests',
          '- Reject requests',
          '  - With a reason',
        ].join('\n'),
      );
      expect(result[5].content).toBe(
        'Roles > Permission matrix\n\nkubectl get roles\n  --all-namespaces',
      );
    });

    it('sends the table to the table chunker with its header on every chunk', () => {
      expect(result[2]).toMatchObject({
        locator: {
          kind: 'table_rows',
          tableIndex: 1,
          rowStart: 2,
          rowEnd: 3,
          columns: ['Permission', 'Reviewer', 'Admin'],
        },
        content: [
          'Roles > Permission matrix',
          '',
          'Permission: Approve request',
          'Reviewer: yes',
          'Admin: yes',
          '',
          'Permission: Delete project',
          'Reviewer: no',
          'Admin: yes',
        ].join('\n'),
      });
    });

    it('leaves out breadcrumbs, metadata, the footer, scripts, styles, handlers, and hidden text', () => {
      for (const left of [
        'Platform Docs',
        'Created by',
        'Document generated',
        ...Object.values(HTML_NEVER_INDEXED),
      ]) {
        expect(allText).not.toContain(left);
      }
    });
  });

  describe('Notion export', () => {
    const result = chunks(NOTION_PAGE_HTML);

    it('reads the properties table as Name: value lines and drops the table of contents', () => {
      expect(result.map((chunk) => [chunk.title, chunk.content])).toEqual([
        ['Onboarding', 'Onboarding\n\nStatus: Done\nOwner: Grace Hopper'],
        [
          'Onboarding > Accounts',
          'Onboarding > Accounts\n\nCreate the accounts first.\n\n- Email\n- Chat',
        ],
        [
          'Onboarding > Accounts > Access',
          'Onboarding > Accounts > Access\n\nAsk the owner for access.',
        ],
      ]);
      expect(result[2].locator).toEqual({
        kind: 'section',
        headingPath: ['Onboarding', 'Accounts', 'Access'],
      });
    });
  });

  describe('page title', () => {
    it('is the root of the heading paths when no heading repeats it', () => {
      expect(
        chunks(
          page('<h1>Overview</h1><p>Text.</p>', '<title>Handbook</title>'),
        ).map((chunk) => chunk.locator),
      ).toEqual([{ kind: 'section', headingPath: ['Handbook', 'Overview'] }]);
    });

    it('also holds the text before the first heading', () => {
      expect(
        chunks(
          page(
            '<p>Intro.</p><h2>Scope</h2><p>Body.</p>',
            '<title>Handbook</title>',
          ),
        ).map((chunk) => [chunk.locator, chunk.content]),
      ).toEqual([
        [{ kind: 'section', headingPath: ['Handbook'] }, 'Handbook\n\nIntro.'],
        [
          { kind: 'section', headingPath: ['Handbook', 'Scope'] },
          'Handbook > Scope\n\nBody.',
        ],
      ]);
    });

    it('is dropped when the first heading is the title, with or without a site name', () => {
      for (const title of ['Overview', 'overview', 'Overview | Acme Wiki']) {
        expect(
          chunks(
            page('<h1>Overview</h1><p>Text.</p>', `<title>${title}</title>`),
          ).map((chunk) => chunk.title),
        ).toEqual(['Overview']);
      }
    });

    it('is not needed: text outside any heading cites the source lines', () => {
      const result = chunks(
        '<html><body>\n<p>First.</p>\n<p>Second.</p>\n</body></html>',
      );

      expect(result).toMatchObject([
        {
          title: null,
          content: 'First.\n\nSecond.',
          locator: { kind: 'lines', startLine: 2, endLine: 3 },
        },
      ]);
    });
  });

  describe('text blocks', () => {
    it('breaks lines at <br> and collapses other whitespace', () => {
      expect(
        chunks(
          page('<p>one\n   two<br>three&nbsp;&nbsp;four<br><br>five</p>'),
        )[0].content,
      ).toBe('one two\nthree four\nfive');
    });

    it('splits blocks at block elements and joins inline elements', () => {
      expect(
        chunks(
          page(
            '<div>a <b>bold</b> and <a href="x">link</a><p>next</p>tail</div>',
          ),
        )[0].content,
      ).toBe('a bold and link\n\nnext\n\ntail');
    });

    it('keeps alt text of images and numbers ordered items and definitions', () => {
      expect(
        chunks(
          page(
            '<p>See <img src="a.png" alt="the diagram"> here.</p><ol><li>one</li><li>two</li></ol><dl><dt>Term</dt><dd>Meaning</dd></dl><img src="b.png">',
          ),
        )[0].content,
      ).toBe('See the diagram here.\n\n1. one\n2. two\n\nTerm\n  Meaning');
    });

    it('cuts out forms, embedded objects, and elements the page hides', () => {
      const result = chunks(
        page(
          '<p>kept</p><button>Click</button><form><input value="x"><select><option>o</option></select></form><iframe>f</iframe><svg><text>s</text></svg><template><p>t</p></template><noscript>n</noscript><div hidden>h1</div><div aria-hidden="true">h2</div><div style="visibility:hidden">h3</div>',
        ),
      );

      expect(result.map((chunk) => chunk.content)).toEqual(['kept']);
    });

    it('never reads comments or attributes other than alt', () => {
      const result = chunks(
        page(
          '<!-- comment-marker --><p title="title-marker" data-x="data-marker">kept</p>',
        ),
      );

      expect(result.map((chunk) => chunk.content)).toEqual(['kept']);
    });

    it('names an empty heading nothing and skips it', () => {
      expect(summary(page('<h2> </h2><p>text</p>'))).toEqual([[null, 'lines']]);
    });
  });

  describe('tables', () => {
    const tableChunks = (table: string) =>
      chunks(page(table)).filter(
        (chunk) => chunk.locator.kind === 'table_rows',
      );

    it('uses the first row as the header without a <thead>', () => {
      const [chunk] = tableChunks(
        '<table><tr><td>Role</td><td>Can publish</td></tr><tr><td>Admin</td><td>yes</td></tr></table>',
      );

      expect(chunk.content).toBe('Role: Admin\nCan publish: yes');
      expect(chunk.locator).toMatchObject({ columns: ['Role', 'Can publish'] });
    });

    it('joins several head rows and fills columns that a span covers with empty cells', () => {
      const [chunk] = tableChunks(
        '<table><thead><tr><th colspan="2">Access</th><th></th></tr><tr><th>Role</th><th>Read</th><th>Write</th></tr></thead><tbody><tr><td>Admin</td><td>yes</td><td>yes</td></tr></tbody></table>',
      );

      expect(chunk.locator).toMatchObject({
        columns: ['Access Role', 'Read', 'Write'],
      });
    });

    it('keeps nested tables as text of their cell and drops empty rows', () => {
      const [chunk] = tableChunks(
        '<table><tr><th>Role</th><th>Notes</th></tr><tr><td> </td><td></td></tr><tr><td>Admin</td><td><table><tr><td>inner</td><td>cells</td></tr></table></td></tr></table>',
      );

      expect(chunk.content).toBe('Role: Admin\nNotes: inner cells');
    });

    it('caps a column span', () => {
      const [chunk] = tableChunks(
        '<table><tr><th colspan="999999">Wide</th></tr><tr><td colspan="x">a</td><td>b</td></tr></table>',
      );

      expect(
        chunk.locator.kind === 'table_rows' && chunk.locator.columns.length,
      ).toBe(100);
    });

    it('writes a table without data rows as one line, and an empty table as nothing', () => {
      expect(
        chunks(
          page('<table><tr><th>Only</th><th>header</th></tr></table>'),
        ).map((chunk) => chunk.content),
      ).toEqual(['Only | header']);
      expect(
        chunks(page('<table><tr><td></td></tr></table><table></table>')),
      ).toEqual([]);
    });

    it('numbers tables in the order they appear', () => {
      const result = tableChunks(
        '<table><tr><th>A</th></tr><tr><td>1</td></tr></table><table><tr><th>B</th></tr><tr><td>2</td></tr></table>',
      );

      expect(
        result.map(
          (chunk) =>
            chunk.locator.kind === 'table_rows' && chunk.locator.tableIndex,
        ),
      ).toEqual([1, 2]);
    });
  });
});
