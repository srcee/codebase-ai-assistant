import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import { factoryJobs } from '../../../database/schema/factory-jobs/table';
import { factoryRounds } from '../../../database/schema/factory-rounds/table';
import { FactoryDatabaseService } from '../../database/database.service';
import type { UntrustedPart } from '../utils/quote-untrusted';

const MAX_JOBS = 3;
const MAX_FINDINGS_PER_JOB = 3;
const MAX_CHARS = 1500;

/** Findings and fixes of earlier merged jobs of the same project that touched the same files; rejected and closed jobs are never used. */
@Injectable()
export class JobMemoryService {
  constructor(private readonly database: FactoryDatabaseService) {}

  async forPaths(
    projectId: string,
    currentJobId: string,
    paths: string[],
  ): Promise<UntrustedPart[]> {
    if (paths.length === 0) return [];
    const db = this.database.requireDatabase();
    const merged = await db
      .select()
      .from(factoryJobs)
      .where(
        and(
          eq(factoryJobs.projectId, projectId),
          eq(factoryJobs.status, 'merged'),
        ),
      )
      .orderBy(desc(factoryJobs.finishedAt))
      .limit(50);
    const candidates = merged.filter((job) => job.id !== currentJobId);
    if (candidates.length === 0) return [];
    const ids = candidates.map((job) => job.id);
    const wanted = new Set(paths);
    const rounds = await db
      .select()
      .from(factoryRounds)
      .where(inArray(factoryRounds.jobId, ids));
    const related = new Set(
      rounds
        .filter((round) =>
          (round.changedPaths ?? []).some((path) => wanted.has(path)),
        )
        .map((round) => round.jobId),
    );
    const chosen = candidates
      .filter((job) => related.has(job.id))
      .slice(0, MAX_JOBS);
    if (chosen.length === 0) return [];
    const artifacts = await db
      .select()
      .from(factoryArtifacts)
      .where(
        inArray(
          factoryArtifacts.jobId,
          chosen.map((job) => job.id),
        ),
      )
      .orderBy(factoryArtifacts.createdAt);
    const parts: UntrustedPart[] = [];
    for (const job of chosen) {
      const own = artifacts.filter((artifact) => artifact.jobId === job.id);
      const findings = own.filter(
        (artifact) =>
          artifact.kind.startsWith('review_') && artifact.verdict === 'CHANGES',
      );
      for (const finding of findings.slice(0, MAX_FINDINGS_PER_JOB)) {
        const later = own.find(
          (artifact) =>
            artifact.kind === 'build_notes' &&
            artifact.createdAt > finding.createdAt,
        );
        parts.push({
          label: `EARLIER FINDING ${parts.length + 1}`,
          content: [
            `job issue #${job.issueNumber}`,
            finding.body.slice(0, MAX_CHARS),
            later ? `fix notes:\n${later.body.slice(0, MAX_CHARS)}` : '',
          ]
            .filter(Boolean)
            .join('\n---\n'),
        });
      }
    }
    return parts;
  }
}
