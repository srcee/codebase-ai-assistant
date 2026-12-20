import { Module } from '@nestjs/common';
import { GitService } from './services/git.service';
import { ProjectLockService } from './services/project-lock.service';
import { WorktreeService } from './services/worktree.service';

@Module({
  providers: [GitService, ProjectLockService, WorktreeService],
  exports: [GitService, ProjectLockService, WorktreeService],
})
export class WorkspaceModule {}
