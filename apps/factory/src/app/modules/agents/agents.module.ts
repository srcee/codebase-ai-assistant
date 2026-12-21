import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { FactoryEgressModule } from '../egress/egress.module';
import { JobsModule } from '../jobs/jobs.module';
import { ModelsModule } from '../models/models.module';
import { RunnerModule } from '../runner/runner.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { ClaudeCodeRuntime } from './adapters/claude-code/claude-code.runtime';
import { CodexRuntime } from './adapters/codex/codex.runtime';
import { BuilderService } from './services/builder.service';
import { FactoryAgentsService } from './services/factory-agents.service';
import { JobMemoryService } from './services/job-memory.service';
import { RetrievalTokensService } from './services/retrieval-tokens.service';
import { RuntimeHomeService } from './services/runtime-home.service';
import {
  AGENT_RUNTIMES_TOKEN,
  type AgentRuntimeRegistry,
} from './types/agent-runtime';

@Module({
  imports: [
    DatabaseModule,
    FactoryEgressModule,
    JobsModule,
    ModelsModule,
    RunnerModule,
    WorkspaceModule,
  ],
  providers: [
    ClaudeCodeRuntime,
    CodexRuntime,
    {
      provide: AGENT_RUNTIMES_TOKEN,
      useFactory: (
        claude: ClaudeCodeRuntime,
        codex: CodexRuntime,
      ): AgentRuntimeRegistry => ({ 'claude-code': claude, codex }),
      inject: [ClaudeCodeRuntime, CodexRuntime],
    },
    BuilderService,
    FactoryAgentsService,
    JobMemoryService,
    RetrievalTokensService,
    RuntimeHomeService,
  ],
  exports: [
    BuilderService,
    FactoryAgentsService,
    JobMemoryService,
    RetrievalTokensService,
  ],
})
export class AgentsModule {}
