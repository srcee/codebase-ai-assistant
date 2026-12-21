import { Logger, Module } from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../config/factory-config';
import { ContainerRunnerAdapter } from './adapters/container/container-runner.adapter';
import { HostRunnerAdapter } from './adapters/host/host-runner.adapter';
import { RUNNER_PORT, type CommandRunner } from './types/command-runner';

export function selectRunner(
  config: FactoryConfig,
  logger: Pick<Logger, 'warn'> = new Logger('RunnerModule'),
): CommandRunner {
  if (config.runnerMode === 'host') {
    logger.warn(
      'Host runner: repository and agent code runs as the factory user. Use it for trusted repositories only.',
    );
    return new HostRunnerAdapter();
  }
  return new ContainerRunnerAdapter(config);
}

@Module({
  providers: [
    {
      provide: RUNNER_PORT,
      useFactory: (config: FactoryConfig) => selectRunner(config),
      inject: [FACTORY_CONFIG],
    },
  ],
  exports: [RUNNER_PORT],
})
export class RunnerModule {}
