import { ConflictException } from '@nestjs/common';
import type { JobStatus } from '../../../database/schema/shared/values';

export class IllegalJobTransitionError extends ConflictException {
  constructor(
    readonly from: JobStatus,
    readonly to: JobStatus,
  ) {
    super(`A ${from} job cannot move to ${to}`);
  }
}
