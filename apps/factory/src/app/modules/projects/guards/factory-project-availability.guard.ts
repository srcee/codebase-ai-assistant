import { type CanActivate, Inject, Injectable } from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { FactoryUnavailableError } from '../errors/factory-unavailable.error';

@Injectable()
export class FactoryProjectAvailabilityGuard implements CanActivate {
  constructor(@Inject(FACTORY_CONFIG) private readonly config: FactoryConfig) {}

  canActivate(): boolean {
    if (!this.config.externalDisclosureEnabled) {
      throw new FactoryUnavailableError();
    }
    return true;
  }
}
