import { randomBytes } from 'node:crypto';
import type { GrepResponse } from '@codebase-ai/contracts';
import { singleLine } from '../utils/single-line';
import { UNTRUSTED_CONTENT_NOTICE } from './format-search-result';

/** A fresh token per call that no quoted text contains, so a line cannot fake a block boundary. */
function boundaryToken(response: GrepResponse): string {
  const texts = [
    ...response.matches.flatMap((match) => [match.text, match.relativePath]),
    ...response.files.map((file) => file.relativePath),
  ];
  for (;;) {
    const token = randomBytes(12).toString('hex');
    if (!texts.some((text) => text.includes(token))) return token;
  }
}

function summaryOf(response: GrepResponse): string[] {
  const { totalHits, fileCount, matches, searchedFiles } = response;
  const coverage = `Searched ${searchedFiles} indexed files. The indexer skipped ${response.skippedPaths} paths (ignored, excluded, binary, or too large) and failed on ${response.failedFiles} files; those cannot be searched.`;
  if (totalHits === 0) {
    return [
      `No line matches in the ${searchedFiles} indexed files searched.`,
      coverage,
    ];
  }
  return [
    `${totalHits} matching lines in ${fileCount} files.${
      response.truncated
        ? ` Showing the first ${matches.length}; narrow the pattern, name sources, or add pathGlob to see the rest.`
        : ' All of them are listed.'
    }`,
    coverage,
  ];
}

/** Paths and names come from the user's files, so they are shown on one line each. */
export function formatGrepResult(response: GrepResponse): string {
  const lines = [UNTRUSTED_CONTENT_NOTICE, ...summaryOf(response)];
  const token = boundaryToken(response);

  if (response.matches.length > 0) {
    lines.push('', `<<<MATCHES id=${token}>>>`);
    let heading = '';
    for (const match of response.matches) {
      const next = `[${singleLine(match.projectName)} / ${singleLine(match.sourceName)}]`;
      if (next !== heading) {
        heading = next;
        lines.push(heading);
      }
      lines.push(
        `${singleLine(match.relativePath)}:${match.line}: ${singleLine(match.text)}`,
      );
    }
    lines.push(`<<<END MATCHES id=${token}>>>`);
  }

  if (response.files.length > 0) {
    lines.push('', `<<<FILES id=${token}>>>`);
    for (const file of response.files) {
      lines.push(
        `${file.hits} ${singleLine(file.sourceName)}:${singleLine(file.relativePath)}`,
      );
    }
    lines.push(`<<<END FILES id=${token}>>>`);
  }
  return lines.join('\n');
}
