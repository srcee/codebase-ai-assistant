import type {
  JobStatus,
  WaitReason,
} from '../../../database/schema/shared/values';

/** A programming error: the caller asked for a wait reason the status does not accept. */
export class InvalidWaitReasonError extends Error {
  constructor(status: JobStatus, waitReason: WaitReason | null) {
    super(`A ${status} job cannot have wait reason ${waitReason ?? 'none'}`);
    this.name = 'InvalidWaitReasonError';
  }
}
