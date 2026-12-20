import { UnprocessableEntityException } from '@nestjs/common';

export class GateNotConfiguredError extends UnprocessableEntityException {
  constructor() {
    super('The checks command is not configured for this project');
  }
}
