import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { CREDENTIALS_KEY } from '../decorators/credentials.decorator';
import type { CredentialRequest } from '../decorators/current-credential.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ApiTokenService } from '../modules/auth/services/api-token.service';
import { FactoryApiTokenService } from '../modules/auth/services/factory-api-token.service';
import { RetrievalTokenService } from '../modules/auth/services/retrieval-token.service';
import type {
  CredentialKind,
  RequestCredential,
} from '../modules/auth/types/request-credential';

const BEARER = /^Bearer ([^\s]{1,512})$/i;
const DEFAULT_CREDENTIALS: readonly CredentialKind[] = ['main'];

/** Identifies the caller from its bearer token, then lets a route accept only the credential kinds it names. */
@Injectable()
export class ApiTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: ApiTokenService,
    private readonly factoryTokens: FactoryApiTokenService,
    private readonly retrievalTokens: RetrievalTokenService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<CredentialRequest>();
    const header = request.headers.authorization;
    const candidate =
      header === undefined ? undefined : BEARER.exec(header)?.[1];
    const credential =
      candidate === undefined ? undefined : this.identify(candidate);
    if (credential) {
      const accepted =
        this.reflector.getAllAndOverride<CredentialKind[] | undefined>(
          CREDENTIALS_KEY,
          [context.getHandler(), context.getClass()],
        ) ?? DEFAULT_CREDENTIALS;
      if (!accepted.includes(credential.kind)) {
        throw new ForbiddenException('This credential cannot call this route');
      }
      request.credential = credential;
      return true;
    }

    http.getResponse<Response>().setHeader('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedException('Missing or invalid API token');
  }

  private identify(candidate: string): RequestCredential | undefined {
    if (this.tokens.matches(candidate)) return { kind: 'main' };
    if (this.factoryTokens.matches(candidate)) return { kind: 'factory' };
    const grant = this.retrievalTokens.verify(candidate);
    return grant
      ? {
          kind: 'retrieval',
          projectId: grant.projectId,
          tokenId: grant.tokenId,
        }
      : undefined;
  }
}
