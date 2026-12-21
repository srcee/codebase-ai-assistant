import type { factoryJobEvents } from '../../../database/schema/factory-job-events/table';
import type { factoryJobs } from '../../../database/schema/factory-jobs/table';
import type { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import type { factoryRounds } from '../../../database/schema/factory-rounds/table';

export type JobRow = typeof factoryJobs.$inferSelect;
export type JobEventRow = typeof factoryJobEvents.$inferSelect;
export type RoundRow = typeof factoryRounds.$inferSelect;
export type ArtifactRow = typeof factoryArtifacts.$inferSelect;

/** Columns a transition may write together with the status; status and wait reason are never part of it. */
export type JobPatch = Partial<
  Pick<
    JobRow,
    | 'branch'
    | 'worktreePath'
    | 'settingsSnapshot'
    | 'startedAt'
    | 'runRequestedAt'
    | 'diskUsageBytes'
    | 'risk'
    | 'surfaces'
    | 'prNumber'
    | 'prNodeId'
    | 'roundLimit'
  >
>;
