import { loadFactoryConfig } from '../../../config/factory-config';
import { FactoryUnavailableError } from '../errors/factory-unavailable.error';
import { FactoryProjectAvailabilityGuard } from './factory-project-availability.guard';

describe('FactoryProjectAvailabilityGuard', () => {
  it('reports the factory unavailable while external disclosure is off', () => {
    const guard = new FactoryProjectAvailabilityGuard(loadFactoryConfig({}));

    expect(() => guard.canActivate()).toThrow(FactoryUnavailableError);
  });

  it('allows requests once external disclosure is on', () => {
    const guard = new FactoryProjectAvailabilityGuard(
      loadFactoryConfig({ EXTERNAL_DISCLOSURE_ENABLED: 'true' }),
    );

    expect(guard.canActivate()).toBe(true);
  });
});
