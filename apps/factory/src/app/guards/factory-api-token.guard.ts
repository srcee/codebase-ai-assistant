import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { FACTORY_PUBLIC_ROUTE } from '../decorators/public.decorator';
import { FactoryTokenService } from '../modules/auth/services/factory-token.service';

const BEARER = /^Bearer ([^\s]{1,512})$/i;

@Injectable()
export class FactoryApiTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: FactoryTokenService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (
      this.reflector.getAllAndOverride<boolean>(FACTORY_PUBLIC_ROUTE, [
        context.getHandler(),
        context.getClass(),
      ])
    ) {
      return true;
    }
    const http = context.switchToHttp();
    const authorization = http.getRequest<Request>().headers.authorization;
    const candidate =
      authorization === undefined ? undefined : BEARER.exec(authorization)?.[1];
    if (candidate && this.tokens.matches(candidate)) return true;
    http.getResponse<Response>().setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Missing or invalid factory token');
  }
}
