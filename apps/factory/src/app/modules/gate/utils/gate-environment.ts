import { resolveCheckEnvironment } from '../../settings/utils/check-environment';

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

export interface GateEnvironmentInput {
  declared: Record<string, string>;
  slot: number;
  reserved: ReadonlySet<string>;
  source?: NodeJS.ProcessEnv;
}

/** Only an allowlist of the factory's own variables, the slot, and the project's declarations reach the checks. */
export function buildGateEnvironment({
  declared,
  slot,
  reserved,
  source = process.env,
}: GateEnvironmentInput): Record<string, string> {
  const environment: Record<string, string> = {};
  for (const [name, value] of Object.entries(source)) {
    if (value !== undefined && allowed(name)) environment[name] = value;
  }
  environment['FACTORY_JOB_SLOT'] = String(slot);
  return {
    ...environment,
    ...resolveCheckEnvironment(declared, slot, reserved),
  };
}
