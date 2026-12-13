/** Built-in number formats that show a date or time (ECMA-376 18.8.30, plus the CJK date ids). */
const BUILT_IN_DATE_FORMATS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36,
  45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58,
]);
const MS_PER_DAY = 86_400_000;
const EPOCH_1900 = Date.UTC(1899, 11, 30);
const EPOCH_1904 = Date.UTC(1904, 0, 1);

/** True for a built-in date id, or a custom code with date or time tokens outside quotes, escapes and colors. */
export function isDateFormat(numFmtId: number, formatCode?: string): boolean {
  if (BUILT_IN_DATE_FORMATS.has(numFmtId)) return true;
  if (formatCode === undefined) return false;
  const tokens = formatCode
    .replace(/"[^"]*"/g, '')
    .replace(/\\./g, '')
    .replace(/\[(?![hms]+\])[^\]]*\]/gi, '')
    .split(';')[0];
  return /[dmyhs]/i.test(tokens);
}

/** An Excel serial date as `YYYY-MM-DD`, `YYYY-MM-DD HH:MM[:SS]`, or `HH:MM[:SS]` below one day. */
export function serialToIso(serial: number, date1904: boolean): string {
  // The 1900 system counts a 29 February 1900 that never existed.
  const days = !date1904 && serial < 60 ? serial + 1 : serial;
  const ms = Math.round(
    (date1904 ? EPOCH_1904 : EPOCH_1900) + days * MS_PER_DAY,
  );
  const iso = new Date(ms).toISOString();
  const date = iso.slice(0, 10);
  const seconds = iso.slice(17, 19);
  const time = seconds === '00' ? iso.slice(11, 16) : iso.slice(11, 19);
  if (serial < 1) return time;
  return Number.isInteger(serial) ? date : `${date} ${time}`;
}
