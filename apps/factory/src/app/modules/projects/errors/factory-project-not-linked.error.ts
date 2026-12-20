import { ConflictException } from '@nestjs/common';

export class FactoryProjectNotLinkedError extends ConflictException {
  constructor() {
    super('Factory project is not linked');
  }
}
