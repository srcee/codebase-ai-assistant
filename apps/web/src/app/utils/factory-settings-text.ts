export function environmentToText(environment: Record<string, string>): string {
  return Object.entries(environment)
    .map(([name, value]) => `${name}=${value}`)
    .join('\n');
}

export type ParsedEnvironment =
  | { ok: true; value: Record<string, string> }
  | { ok: false; line: number };

/** One `NAME=value` per line; blank lines are skipped and the value may contain `=`. */
export function parseEnvironmentText(text: string): ParsedEnvironment {
  const value: Record<string, string> = {};
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line === '') continue;
    const separator = line.indexOf('=');
    if (separator < 1) return { ok: false, line: index + 1 };
    value[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
  }
  return { ok: true, value };
}

export const pathsToText = (paths: string[]): string => paths.join('\n');

export const parsePathsText = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
