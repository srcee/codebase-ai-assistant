import { ForbiddenException } from '@nestjs/common';

export class FactoryProjectNotPublicError extends ForbiddenException {
  constructor() {
    super('Project is not public');
  }
}
