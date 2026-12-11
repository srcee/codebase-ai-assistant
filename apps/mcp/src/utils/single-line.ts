/** Metadata comes from file names and headings, so it must not break the block layout. */
export const singleLine = (value: string): string =>
  value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim();
