import { ConflictException } from '@nestjs/common';

export class ActiveJobExistsError extends ConflictException {
  constructor() {
    super('This issue already has an active job');
  }
}
