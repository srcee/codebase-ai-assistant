import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { Logger } from '@nestjs/common';

const logger = new Logger('FactoryHttp');

export function factoryRequestLoggingMiddleware(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const requestId = randomUUID();
  const started = Date.now();
  response.setHeader('X-Request-Id', requestId);
  response.on('finish', () => {
    const level = response.statusCode >= 500 ? 'error' : 'log';
    logger[level](
      `${request.method} ${request.route?.path ?? '<unmatched>'} ${response.statusCode} ${Date.now() - started}ms`,
    );
  });
  next();
}
