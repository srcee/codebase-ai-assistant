import { FactoryEgressError } from '../../egress/errors/factory-egress.error';
import { FactoryUnavailableError } from '../../projects/errors/factory-unavailable.error';
import { isTransientOutage } from './is-transient-outage';

describe('isTransientOutage', () => {
  it.each([
    new FactoryEgressError('network'),
    new FactoryEgressError('timeout'),
    new FactoryEgressError('http', 502),
    new FactoryEgressError('http', 429),
    new FactoryUnavailableError(),
  ])('retries %p', (error) => {
    expect(isTransientOutage(error)).toBe(true);
  });

  it.each([
    new FactoryEgressError('blocked'),
    new FactoryEgressError('invalid-response'),
    new FactoryEgressError('http', 404),
    new Error('boom'),
    'text',
  ])('does not retry %p', (error) => {
    expect(isTransientOutage(error)).toBe(false);
  });
});
