import { NotFoundException } from '@nestjs/common';

export class JobNotFoundError extends NotFoundException {
  constructor() {
    super('Job not found');
  }
}
