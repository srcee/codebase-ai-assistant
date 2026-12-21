import type { FactoryModelProtocol } from '../../../config/factory-config';
import {
  AGENT_RUNTIMES,
  type AgentRuntimeId,
} from '../../../database/schema/shared/values';

/** The only place that says which wire format each coding runtime can drive. */
export const RUNTIME_PROTOCOL: Record<AgentRuntimeId, FactoryModelProtocol> = {
  'claude-code': 'anthropic-messages',
  codex: 'openai-chat',
};

export function runtimesFor(protocol: FactoryModelProtocol): AgentRuntimeId[] {
  return AGENT_RUNTIMES.filter(
    (runtime) => RUNTIME_PROTOCOL[runtime] === protocol,
  );
}

/** The configured runtime when it suits the protocol, otherwise the one that does, or null when none can. */
export function resolveBuilderRuntime(
  protocol: FactoryModelProtocol,
  configured: AgentRuntimeId | null | undefined,
): AgentRuntimeId | null {
  if (configured) {
    return RUNTIME_PROTOCOL[configured] === protocol ? configured : null;
  }
  return runtimesFor(protocol)[0] ?? null;
}
