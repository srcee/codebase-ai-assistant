import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);

function hostname(value: string, withScheme: boolean): string | undefined {
  try {
    return new URL(withScheme ? value : `http://${value}`).hostname;
  } catch {
    return undefined;
  }
}

@Injectable()
export class FactoryLoopbackGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const host = request.headers.host;
    const origin = request.headers.origin;
    if (
      !host ||
      !loopback.has(hostname(host, false) ?? '') ||
      (origin !== undefined && !loopback.has(hostname(origin, true) ?? '')) ||
      request.headers['sec-fetch-site'] === 'cross-site'
    ) {
      throw new ForbiddenException('Request rejected');
    }
    return true;
  }
}
