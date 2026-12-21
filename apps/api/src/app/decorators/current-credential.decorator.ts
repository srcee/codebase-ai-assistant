import {
  type ExecutionContext,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import type { Request } from 'express';
import type { RequestCredential } from '../modules/auth/types/request-credential';

export type CredentialRequest = Request & { credential?: RequestCredential };

/** The credential ApiTokenGuard proved for this request; a route that is not guarded has none. */
export const CurrentCredential = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestCredential => {
    const credential = context
      .switchToHttp()
      .getRequest<CredentialRequest>().credential;
    if (!credential) throw new UnauthorizedException();
    return credential;
  },
);
