import type { FactoryConfig } from '../../../config/factory-config';

const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const MAX_ENTRIES = 50;
const MAX_VALUE_LENGTH = 500;
const SLOT_VARIABLE = '${FACTORY_JOB_SLOT}';

/** Names a project may never declare: factory internals, host tokens, and database or API credentials. */
export function reservedEnvironmentNames(
  config: Pick<FactoryConfig, 'githubHosts'>,
): Set<string> {
  return new Set(
    [
      'DATABASE_URL',
      'ASSISTANT_API_URL',
      'ASSISTANT_API_TOKEN_FILE',
      'EXTERNAL_DISCLOSURE_ENABLED',
      ...config.githubHosts.map((host) => host.tokenEnv),
    ].map((name) => name.toUpperCase()),
  );
}

export function isReservedEnvironmentName(
  name: string,
  reserved: ReadonlySet<string>,
): boolean {
  const upper = name.toUpperCase();
  return upper.startsWith('FACTORY_') || reserved.has(upper);
}

/** Returns one message per problem; an empty list means the declaration is acceptable. */
export function validateCheckEnvironment(
  declared: Record<string, unknown>,
  reserved: ReadonlySet<string>,
): string[] {
  const problems: string[] = [];
  const entries = Object.entries(declared);
  if (entries.length > MAX_ENTRIES) {
    problems.push(`at most ${MAX_ENTRIES} variables are allowed`);
  }
  for (const [name, value] of entries) {
    if (!NAME.test(name)) problems.push(`invalid variable name "${name}"`);
    else if (isReservedEnvironmentName(name, reserved)) {
      problems.push(`variable name "${name}" is reserved`);
    }
    if (
      typeof value !== 'string' ||
      value.length > MAX_VALUE_LENGTH ||
      value.includes('\0')
    ) {
      problems.push(`invalid value for "${name}"`);
    }
  }
  return problems;
}

/** Fills `${FACTORY_JOB_SLOT}` and evaluates plain sums such as `4300+${FACTORY_JOB_SLOT}`. */
export function resolveCheckEnvironment(
  declared: Record<string, string>,
  slot: number,
  reserved: ReadonlySet<string>,
): Record<string, string> {
  const resolved: Record<string, string> = {};
  for (const [name, value] of Object.entries(declared)) {
    if (!NAME.test(name) || isReservedEnvironmentName(name, reserved)) continue;
    const substituted = value.split(SLOT_VARIABLE).join(String(slot));
    resolved[name] = /^\d+(\s*[+-]\s*\d+)+$/.test(substituted)
      ? String(evaluateSum(substituted))
      : substituted;
  }
  return resolved;
}

function evaluateSum(expression: string): number {
  const terms = expression.replace(/\s+/g, '').match(/[+-]?\d+/g) ?? [];
  return terms.reduce((sum, term) => sum + Number(term), 0);
}
