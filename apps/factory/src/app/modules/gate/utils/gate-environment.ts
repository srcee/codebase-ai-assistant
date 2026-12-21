import { resolveCheckEnvironment } from '../../settings/utils/check-environment';

export interface GateEnvironmentInput {
  declared: Record<string, string>;
  slot: number;
  reserved: ReadonlySet<string>;
}

/** The slot and the project's declarations; the runner adds its own allowlisted base. */
export function buildGateEnvironment({
  declared,
  slot,
  reserved,
}: GateEnvironmentInput): Record<string, string> {
  return {
    FACTORY_JOB_SLOT: String(slot),
    ...resolveCheckEnvironment(declared, slot, reserved),
  };
}
