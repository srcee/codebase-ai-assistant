import { join } from 'node:path';
import { CANARY_SECRET } from '@codebase-ai/shared-testing';
import { type FixtureFiles, writeFiles } from './fixture-repository';
import { buildDocx } from './fixture-docx';
import { CONFLUENCE_PAGE_HTML } from './fixture-html';
import { buildOdp, buildOds, buildOdt } from './fixture-odf';
import { buildPdf, type FixturePdfLine } from './fixture-pdf';
import { buildPptx } from './fixture-pptx';
import { buildXlsx } from './fixture-workbook';
import type { Sandbox } from './sandbox';

export const ROLES_DOCUMENT = [
  '# Roles',
  '',
  'Every user has exactly one role.',
  '',
  '## Reviewer',
  '',
  'A reviewer approves or rejects change requests.',
  '',
  '### Permissions',
  '',
  '| Permission | Reviewer | Admin |',
  '| --- | --- | --- |',
  '| Approve request | yes | yes |',
  '| Delete project | no | yes |',
  '',
].join('\n');

export const HANDBOOK_PAGES: readonly (readonly FixturePdfLine[])[] = [
  [
    { text: 'Handbook', size: 20, bold: true },
    'This handbook describes how releases are published.',
    { text: 'Releases', size: 16, bold: true, gap: 12 },
    'A release needs one approval before it is published.',
  ],
  [
    { text: 'Rollbacks', size: 16, bold: true },
    'A rollback restores the previous release.',
  ],
  ['The on-call engineer approves emergency rollbacks.'],
];

// Fixed content on purpose: specs assert on headings and paths, and faker is unseeded.
export const SAMPLE_DOCUMENTS: Readonly<FixtureFiles> = {
  '.env': `TOKEN=${CANARY_SECRET}\n`,
  '.gitignore': 'drafts/\n',
  'design/mockup.png': Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]),
  'drafts/plan.md': '# Plan\n\nNot ready.\n',
  'node_modules/tool/readme.md': '# Tool\n',
  'notes/binary.txt': Uint8Array.from([0x41, 0x00, 0x42]),
  'notes/glossary.txt':
    'Change request: a proposed edit to a project.\n\nRelease: a published version.\n',
  'notes/leaked.md': `# Setup\n\nTOKEN=${CANARY_SECRET}\n`,
  'specs/confluence.html': CONFLUENCE_PAGE_HTML,
  // An OLE header: pre-2007 Word files are skipped as legacy-format.
  'specs/legacy.doc': Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]),
  'specs/requirements.docx': buildDocx([
    { text: 'Requirements', style: 'Heading1' },
    'The system shall record every approval.',
    { text: 'Approvals', style: 'Heading2' },
    { text: 'Production needs two approvals', list: { numId: 1 } },
    {
      table: [
        ['Role', 'Approve', 'Delete'],
        ['Reviewer', 'yes', 'no'],
        ['Admin', 'yes', 'yes'],
      ],
    },
  ]),
  'specs/diagram.vsdx': Uint8Array.from([0x50, 0x4b, 0x03, 0x04]),
  'specs/guide.odt': buildOdt([
    { heading: 'Guide', level: 1 },
    'Open the project before you start.',
  ]),
  'specs/limits.ods': buildOds([
    {
      name: 'Limits',
      rows: [
        ['Plan', 'Seats', 'Storage'],
        ['Free', 5, 10],
        ['Team', 50, 100],
      ],
    },
  ]),
  'specs/overview.odp': buildOdp([
    { title: 'Overview', body: ['Plans differ by seats.'] },
  ]),
  'specs/slides.pptx': buildPptx([
    {
      title: 'Onboarding',
      body: ['Create the accounts first.'],
      notes: 'Go slowly.',
    },
    { title: 'Access', body: ['Ask the owner for access.'] },
  ]),
  // Three pages, so the running header and footer are recognized; "Rollbacks" runs over pages 2 and 3.
  'specs/handbook.pdf': buildPdf(
    [1, 2, 3].map((page) => ({
      header: 'Acme Handbook',
      footer: `Page ${page} of 3`,
      lines: HANDBOOK_PAGES[page - 1],
    })),
  ),
  'specs/matrix.xlsx': buildXlsx([
    {
      name: 'Matrix',
      rows: [
        ['Role', 'Publish release', 'Archive project'],
        ['Reviewer', 'no', 'no'],
        ['Admin', 'yes', 'yes'],
      ],
    },
  ]),
  'specs/permissions.csv':
    'Permission,Reviewer,Admin\nApprove request,yes,yes\nDelete project,no,yes\n',
  'specs/roles.md': ROLES_DOCUMENT,
  'specs/workflows.md':
    '# Workflows\n\n## Approval\n\nA change request needs one approval before release.\n',
};

/** Writes the sample documents to `<sandbox root>/<name>` and returns that folder. */
export function buildSampleDocuments(sandbox: Sandbox, name = 'docs'): string {
  const path = join(sandbox.root, name);
  writeFiles(path, SAMPLE_DOCUMENTS);
  return path;
}
