import { readXml } from './read-xml';

export type ListKind = 'bullet' | 'number';

/** Whether each list level, keyed `numId:ilvl`, is bulleted or numbered. */
export type DocxNumbering = ReadonlyMap<string, ListKind>;

/** Follows each numbering instance to its abstract definition and reads the format of every level. */
export function readNumbering(xml: Uint8Array | undefined): DocxNumbering {
  const numbering = new Map<string, ListKind>();
  if (!xml) return numbering;
  const levels = new Map<string, ListKind>();
  const instances = new Map<string, string>();
  let abstractId: string | undefined;
  let level: string | undefined;
  let numId: string | undefined;
  readXml(xml, {
    open: (name, attributes) => {
      if (name === 'abstractNum') abstractId = attributes.abstractNumId;
      else if (name === 'lvl') level = attributes.ilvl;
      else if (
        name === 'numFmt' &&
        abstractId !== undefined &&
        level !== undefined
      ) {
        levels.set(
          `${abstractId}:${level}`,
          attributes.val === 'bullet' || attributes.val === 'none'
            ? 'bullet'
            : 'number',
        );
      } else if (name === 'num') numId = attributes.numId;
      else if (name === 'abstractNumId' && numId !== undefined) {
        instances.set(numId, attributes.val ?? '');
      }
    },
    close: (name) => {
      if (name === 'abstractNum') abstractId = undefined;
      else if (name === 'lvl') level = undefined;
      else if (name === 'num') numId = undefined;
    },
  });
  for (const [instance, abstract] of instances) {
    for (let ilvl = 0; ilvl <= 8; ilvl++) {
      const kind = levels.get(`${abstract}:${ilvl}`);
      if (kind) numbering.set(`${instance}:${ilvl}`, kind);
    }
  }
  return numbering;
}
