import { IllegalJobTransitionError } from '../errors/illegal-job-transition.error';
import { JobStateConflictError } from '../errors/job-state-conflict.error';

/** A human or another writer moved the job first; the caller re-reads it on its next turn. */
export const isStaleJobError = (error: unknown): boolean =>
  error instanceof JobStateConflictError ||
  error instanceof IllegalJobTransitionError;
