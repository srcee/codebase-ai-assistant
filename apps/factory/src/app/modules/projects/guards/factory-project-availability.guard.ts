import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { FactoryUnavailableError } from '../errors/factory-unavailable.error';

@Injectable()
export class FactoryProjectAvailabilityGuard implements CanActivate {
  constructor(@Inject(FACTORY_CONFIG) private readonly config: FactoryConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (!request.path.startsWith('/factory')) return true;
    if (!this.config.externalDisclosureEnabled) {
      throw new FactoryUnavailableError();
    }
    return true;
  }
}
