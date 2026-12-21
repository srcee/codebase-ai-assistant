export interface IntakeSummary {
  summary: string;
  risk: string;
  surfaces: string[];
  question?: string;
  reason?: string;
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** The intake artifact stores the agent's answer as JSON; anything else is shown as plain text instead. */
export function parseIntakeArtifact(body: string): IntakeSummary | null {
  try {
    const value = JSON.parse(body) as Record<string, unknown>;
    if (
      typeof value.summary !== 'string' ||
      typeof value.risk !== 'string' ||
      !isStringArray(value.surfaces)
    ) {
      return null;
    }
    return {
      summary: value.summary,
      risk: value.risk,
      surfaces: value.surfaces,
      question: typeof value.question === 'string' ? value.question : undefined,
      reason: typeof value.reason === 'string' ? value.reason : undefined,
    };
  } catch {
    return null;
  }
}
