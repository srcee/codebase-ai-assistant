const CANDIDATES = [',', ';', '\t', '|'] as const;
const SAMPLE_LINES = 20;
const QUOTED = /"(?:[^"]|"")*"/g;

export type Delimiter = (typeof CANDIDATES)[number];

/**
 * Picks the candidate that splits the most sample lines into the same number of fields (quoted text is
 * ignored), preferring more fields on a tie; a comma when nothing splits.
 */
export function detectDelimiter(text: string): Delimiter {
  const lines = text
    .split('\n', SAMPLE_LINES * 4)
    .filter((line) => line.trim() !== '')
    .slice(0, SAMPLE_LINES)
    .map((line) => line.replace(QUOTED, ''));
  let best: { delimiter: Delimiter; score: number; fields: number } = {
    delimiter: ',',
    score: 0,
    fields: 0,
  };
  for (const delimiter of CANDIDATES) {
    const counts = lines.map((line) => line.split(delimiter).length - 1);
    const mode = mostCommon(counts);
    if (mode === 0) continue;
    const score = counts.filter((count) => count === mode).length;
    if (score > best.score || (score === best.score && mode > best.fields)) {
      best = { delimiter, score, fields: mode };
    }
  }
  return best.delimiter;
}

function mostCommon(values: readonly number[]): number {
  const tally = new Map<number, number>();
  let best = 0;
  let bestCount = 0;
  for (const value of values) {
    const count = (tally.get(value) ?? 0) + 1;
    tally.set(value, count);
    if (count > bestCount || (count === bestCount && value > best)) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}
