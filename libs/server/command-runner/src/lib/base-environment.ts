const BASE_ALLOWLIST = new Set(['PATH', 'HOME', 'LANG', 'LANGUAGE', 'TZ']);
const WINDOWS_ALLOWLIST = new Set([
  'SYSTEMROOT',
  'COMSPEC',
  'PATHEXT',
  'TEMP',
  'TMP',
  'USERPROFILE',
]);

function allowed(name: string): boolean {
  const upper = name.toUpperCase();
  return (
    BASE_ALLOWLIST.has(upper) ||
    upper.startsWith('LC_') ||
    (process.platform === 'win32' && WINDOWS_ALLOWLIST.has(upper))
  );
}

/** Only an allowlist of the host process's variables; everything else, secrets included, is dropped. */
export function baseEnvironment(
  source: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const environment: Record<string, string> = {};
  for (const [name, value] of Object.entries(source)) {
    if (value !== undefined && allowed(name)) environment[name] = value;
  }
  return environment;
}
