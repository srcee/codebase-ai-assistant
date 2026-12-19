import { existsSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  FACTORY_CONFIG,
  FactoryConfigError,
  type FactoryConfig,
} from './app/config/factory-config';
import { FactoryTokenFileError } from './app/modules/auth/errors/factory-token-file.error';
import { AppModule } from './app/app.module';
import { configureFactoryApp } from './app/configure-factory-app';

async function bootstrap(): Promise<void> {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    abortOnError: false,
  });
  const config = app.get<FactoryConfig>(FACTORY_CONFIG);
  app.useLogger(new Logger());
  configureFactoryApp(app);
  app.enableShutdownHooks();
  await app.listen(config.port, config.host);
  Logger.log(`Factory listening on http://${config.host}:${config.port}`);
}

bootstrap().catch((error: unknown) => {
  if (
    error instanceof FactoryConfigError ||
    error instanceof FactoryTokenFileError
  ) {
    Logger.error(error.message);
  } else {
    Logger.error(
      `Factory startup failed: ${error instanceof Error ? error.name : 'Unknown'}`,
    );
  }
  process.exit(1);
});
