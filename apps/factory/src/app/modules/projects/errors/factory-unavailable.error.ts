import { ServiceUnavailableException } from '@nestjs/common';

export class FactoryUnavailableError extends ServiceUnavailableException {
  constructor() {
    super('Factory unavailable');
  }
}
