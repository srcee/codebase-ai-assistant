import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { FactoryExceptionFilter } from './filters/factory-exception.filter';
import { factoryRequestLoggingMiddleware } from './middleware/factory-request-logging.middleware';

export function configureFactoryApp(app: INestApplication): void {
  app.use(factoryRequestLoggingMiddleware);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new FactoryExceptionFilter());
}
