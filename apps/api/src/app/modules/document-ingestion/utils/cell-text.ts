/** One line per cell value, so a multi-line cell does not break the `Header: value` layout. */
export function cellText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}
