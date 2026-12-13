const MIN_COLUMNS = 3;
const MIN_ROWS = 2;
const MAX_KEY_CHARS = 100;
const NUMBER_OR_DATE = /^[\d\s.,:/+-]+$/;

/**
 * True when the first column names one entity per row (a role, a permission, a feature): every value is
 * present, short, not a number or date, and unique. Such tables get one extra chunk per row.
 */
export function looksLikeEntityColumn(
  header: readonly string[],
  rows: readonly (readonly string[])[],
): boolean {
  if (header.length < MIN_COLUMNS || rows.length < MIN_ROWS) return false;
  const seen = new Set<string>();
  for (const row of rows) {
    const key = (row[0] ?? '').trim();
    if (
      key === '' ||
      key.length > MAX_KEY_CHARS ||
      NUMBER_OR_DATE.test(key) ||
      seen.has(key.toLowerCase())
    ) {
      return false;
    }
    seen.add(key.toLowerCase());
  }
  return true;
}
