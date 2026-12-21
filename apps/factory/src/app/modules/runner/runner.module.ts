import { Module } from '@nestjs/common';
import { HostRunnerAdapter } from './adapters/host/host-runner.adapter';
import { RUNNER_PORT } from './types/command-runner';

@Module({
  providers: [
    HostRunnerAdapter,
    { provide: RUNNER_PORT, useExisting: HostRunnerAdapter },
  ],
  exports: [RUNNER_PORT],
})
export class RunnerModule {}
