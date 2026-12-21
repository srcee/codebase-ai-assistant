import { SetMetadata } from '@nestjs/common';
import type { CredentialKind } from '../modules/auth/types/request-credential';

export const CREDENTIALS_KEY = 'allowedCredentials';

/** Credentials a route accepts; without it only the main API token gets in. */
export const Credentials = (
  ...kinds: CredentialKind[]
): MethodDecorator & ClassDecorator => SetMetadata(CREDENTIALS_KEY, kinds);
