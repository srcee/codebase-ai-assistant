import { randomBytes } from 'node:crypto';

export interface UntrustedPart {
  /** A fixed label written by the factory, never taken from untrusted text. */
  label: string;
  content: string;
}

/** A fresh token per call that no content contains, so content cannot fake a block boundary. */
function boundaryToken(parts: UntrustedPart[]): string {
  for (;;) {
    const token = randomBytes(12).toString('hex');
    if (!parts.some((part) => part.content.includes(token))) return token;
  }
}

export function quoteUntrusted(parts: UntrustedPart[]): string {
  const token = boundaryToken(parts);
  return parts
    .map(
      (part) =>
        `<<<${part.label} id=${token}>>>\n${part.content}\n<<<END ${part.label} id=${token}>>>`,
    )
    .join('\n');
}
