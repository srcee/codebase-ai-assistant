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
  gateResult: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface JobArtifactResponse {
  id: string;
  roundId: string | null;
  kind: string;
  verdict: string | null;
  body: string;
  createdAt: string;
}

export interface JobDetailResponse {
  job: JobResponse;
  events: JobEventResponse[];
  rounds: JobRoundResponse[];
  artifacts: JobArtifactResponse[];
}
