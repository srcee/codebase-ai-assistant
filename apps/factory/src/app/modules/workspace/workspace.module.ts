import { Module } from '@nestjs/common';
import { GitService } from './services/git.service';
import { JobBranchService } from './services/job-branch.service';
import { ProjectLockService } from './services/project-lock.service';
import { RepoIntegrityService } from './services/repo-integrity.service';
import { WorktreeService } from './services/worktree.service';

@Module({
  providers: [
    GitService,
    JobBranchService,
    ProjectLockService,
    RepoIntegrityService,
    WorktreeService,
  ],
  exports: [
    GitService,
    JobBranchService,
    ProjectLockService,
    RepoIntegrityService,
    WorktreeService,
  ],
})
export class WorkspaceModule {}
