export const SKIP_REASONS = [
  'symlink',
  'excluded-path',
  'secret-filename',
  'custom-exclusion',
  'gitignored',
  'unsupported-extension',
  'too-large',
  'total-size-limit',
  'unreadable',
  'binary',
  'invalid-encoding',
  'line-too-long',
  'secret-content',
  // Document parsers (Stage 11 on).
  'legacy-format',
  'too-many-cells',
  'archive-too-large',
  'encrypted',
  'no-text-layer',
  'too-many-pages',
] as const;

export type SkipReason = (typeof SKIP_REASONS)[number];
