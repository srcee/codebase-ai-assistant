/** Leading bytes of a zip local file header; OOXML and ODF files are zip archives. */
export const ZIP_SIGNATURE: readonly number[] = [0x50, 0x4b, 0x03, 0x04];

/** Entry count cap per archive; Stage 19 adds compression-ratio checks. */
export const ARCHIVE_MAX_ENTRIES = 10000;
