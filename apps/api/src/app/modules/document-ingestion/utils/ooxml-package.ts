import { posix } from 'node:path';
import { readXml } from './read-xml';

const OFFICE_DOCUMENT = /\/officeDocument$/;

/** Path of the main part (workbook, document) that the package relationships point at, or `fallback`. */
export function officeDocumentPath(
  rels: Uint8Array | undefined,
  fallback: string,
): string {
  if (!rels) return fallback;
  let target: string | undefined;
  readXml(rels, {
    open: (name, attributes) => {
      if (
        name === 'Relationship' &&
        OFFICE_DOCUMENT.test(attributes.Type ?? '') &&
        target === undefined
      ) {
        target = attributes.Target;
      }
    },
  });
  return target === undefined ? fallback : resolvePart('', target);
}

export function relsPathOf(partPath: string): string {
  return posix.join(
    posix.dirname(partPath),
    '_rels',
    `${posix.basename(partPath)}.rels`,
  );
}

/** Targets are relative to the source part's folder, or absolute from the package root. */
export function resolvePart(baseDir: string, target: string): string {
  const joined = target.startsWith('/')
    ? target.slice(1)
    : posix.join(baseDir, target);
  return posix.normalize(joined).replace(/^(\.\.\/)+/, '');
}
