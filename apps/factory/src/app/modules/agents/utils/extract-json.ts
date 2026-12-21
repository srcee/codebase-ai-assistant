const FENCED = /^```(?:json)?\s*\n([\s\S]*?)\n```$/;

/** Accepts plain JSON or JSON inside one code fence; returns undefined for anything else. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const candidate = FENCED.exec(trimmed)?.[1] ?? trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    return undefined;
  }
}
