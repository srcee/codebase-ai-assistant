import { ConflictException } from '@nestjs/common';

export class GateSlotsBusyError extends ConflictException {
  constructor() {
    super('All gate slots are busy; try again when a gate finishes');
  }
}
