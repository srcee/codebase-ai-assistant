export interface JobResponse {
  id: string;
  projectId: string;
  issueNumber: number;
  issueTitle: string;
  status: string;
  waitReason: string | null;
  risk: string | null;
  surfaces: string[];
  branch: string | null;
  prNumber: number | null;
  roundCount: number;
  diskUsageBytes: number | null;
  /** Everything the usage ledger recorded for the job so far. */
  costUsd: number;
  /** A human asked for the job to start; without it a queued job may be waiting for that. */
  runRequested: boolean;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface JobEventResponse {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  waitReason: string | null;
  actor: string;
  reasonCode: string;
  note: string | null;
  createdAt: string;
}

export interface JobRoundResponse {
  id: string;
  roundNumber: number;
  /** Why the round started: initial, gate_failed, changes, conflict, or human. */
  trigger: string;
  gateResult: string | null;
  builderExit: string | null;
  headSha: string | null;
  diffStats: { files: number; additions: number; deletions: number } | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface JobArtifactResponse {
  id: string;
  roundId: string | null;
  kind: string;
  verdict: string | null;
  body: string;
  /** Paths of the evidence the agent read; never its content. */
  evidencePaths: string[] | null;
  filesLikelyTouched: string[] | null;
  createdAt: string;
}

export interface JobStepCostResponse {
  role: string;
  connectionId: string;
  model: string;
  promptVersion: string;
  calls: number;
  costUsd: number;
  costEstimated: boolean;
}

export interface JobDetailResponse {
  job: JobResponse;
  /** The job's pull request on its host; null until one is opened. */
  prUrl: string | null;
  events: JobEventResponse[];
  rounds: JobRoundResponse[];
  artifacts: JobArtifactResponse[];
  costUsd: number;
  stepCosts: JobStepCostResponse[];
}
