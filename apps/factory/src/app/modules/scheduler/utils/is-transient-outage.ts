import { FactoryEgressError } from '../../egress/errors/factory-egress.error';
import { FactoryUnavailableError } from '../../projects/errors/factory-unavailable.error';

/** GitHub or the assistant could not be reached right now; trying again later may work. */
export function isTransientOutage(error: unknown): boolean {
  if (error instanceof FactoryUnavailableError) return true;
  if (!(error instanceof FactoryEgressError)) return false;
  if (error.reason === 'network' || error.reason === 'timeout') return true;
  return (
    error.reason === 'http' &&
    error.status !== undefined &&
    (error.status >= 500 || error.status === 429)
  );
}
