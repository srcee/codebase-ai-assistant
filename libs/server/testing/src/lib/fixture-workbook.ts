import { zipSync } from 'fflate';

/** A cell of a synthetic workbook; `{ date }` is an Excel serial shown with a date format. */
export type FixtureCell =
  | string
  | number
  | boolean
  | { date: number }
  | { formula: string; cached: string | number }
  | null;

export interface FixtureSheet {
  name: string;
  state?: 'hidden' | 'veryHidden';
  /** Row 1 first; a `null` row is left out of the sheet XML, as Excel does for empty rows. */
  rows: (readonly FixtureCell[] | null)[];
}

const encode = (text: string) => new TextEncoder().encode(text);
const escape = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const RELATIONSHIP =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

/**
 * Builds an XLSX package laid out like Excel's own output: strings in the shared string table, style 1 as
 * a date (built-in format 14), and the `x:` prefix on the sheet parts when `prefixed` is set.
 */
export function buildXlsx(
  sheets: readonly FixtureSheet[],
  options: { date1904?: boolean; prefixed?: boolean } = {},
): Uint8Array {
  const strings: string[] = [];
  const stringIndex = (text: string) => {
    const found = strings.indexOf(text);
    if (found !== -1) return found;
    strings.push(text);
    return strings.length - 1;
  };
  const p = options.prefixed ? 'x:' : '';
  const ns = options.prefixed ? `xmlns:x="${MAIN}"` : `xmlns="${MAIN}"`;

  const cellXml = (cell: FixtureCell, reference: string): string => {
    if (cell === null) return '';
    if (typeof cell === 'string') {
      return `<${p}c r="${reference}" t="s"><${p}v>${stringIndex(cell)}</${p}v></${p}c>`;
    }
    if (typeof cell === 'number') {
      return `<${p}c r="${reference}"><${p}v>${cell}</${p}v></${p}c>`;
    }
    if (typeof cell === 'boolean') {
      return `<${p}c r="${reference}" t="b"><${p}v>${cell ? 1 : 0}</${p}v></${p}c>`;
    }
    if ('date' in cell) {
      return `<${p}c r="${reference}" s="1"><${p}v>${cell.date}</${p}v></${p}c>`;
    }
    const type = typeof cell.cached === 'string' ? ' t="str"' : '';
    return `<${p}c r="${reference}"${type}><${p}f>${escape(cell.formula)}</${p}f><${p}v>${escape(String(cell.cached))}</${p}v></${p}c>`;
  };

  const sheetParts: Record<string, Uint8Array> = {};
  sheets.forEach((sheet, index) => {
    const rows = sheet.rows
      .map((row, rowIndex) =>
        row === null
          ? ''
          : `<${p}row r="${rowIndex + 1}">${row
              .map((cell, column) =>
                cellXml(cell, `${columnName(column)}${rowIndex + 1}`),
              )
              .join('')}</${p}row>`,
      )
      .join('');
    sheetParts[`xl/worksheets/sheet${index + 1}.xml`] = encode(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><${p}worksheet ${ns}><${p}sheetData>${rows}</${p}sheetData></${p}worksheet>`,
    );
  });

  const sheetList = sheets
    .map(
      (sheet, index) =>
        `<sheet name="${escape(sheet.name)}" sheetId="${index + 1}"${sheet.state ? ` state="${sheet.state}"` : ''} r:id="rId${index + 1}"/>`,
    )
    .join('');
  const sheetRels = sheets
    .map(
      (_, index) =>
        `<Relationship Id="rId${index + 1}" Type="${RELATIONSHIP}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
    )
    .join('');

  return zipSync({
    '[Content_Types].xml': encode('<?xml version="1.0"?><Types/>'),
    '_rels/.rels': encode(
      `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Type="${RELATIONSHIP}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': encode(
      `<?xml version="1.0"?><workbook xmlns="${MAIN}" xmlns:r="${RELATIONSHIP}"><workbookPr${options.date1904 ? ' date1904="1"' : ''}/><sheets>${sheetList}</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': encode(
      `<?xml version="1.0"?><Relationships>${sheetRels}<Relationship Id="rIdS" Type="${RELATIONSHIP}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    ),
    ...sheetParts,
    // Built after the sheets so it holds every string they used.
    'xl/sharedStrings.xml': encode(
      `<?xml version="1.0"?><sst xmlns="${MAIN}">${strings.map((text) => `<si><t xml:space="preserve">${escape(text)}</t></si>`).join('')}</sst>`,
    ),
    'xl/styles.xml': encode(
      `<?xml version="1.0"?><styleSheet xmlns="${MAIN}"><cellStyleXfs><xf numFmtId="0"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`,
    ),
  });
}

function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}
