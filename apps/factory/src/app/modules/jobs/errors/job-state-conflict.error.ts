import { ConflictException } from '@nestjs/common';

export class JobStateConflictError extends ConflictException {
  constructor() {
    super('The job changed state; reload and try again');
  }
}
