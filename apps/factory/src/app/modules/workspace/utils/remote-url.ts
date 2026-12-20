import type { FactoryGitHubHost } from '../../../config/factory-config';
import { InvalidGitRefError } from '../errors/invalid-git-ref.error';

const SEGMENT = /^[A-Za-z0-9_.-]{1,100}$/;

/** The remote never carries credentials; the host token is supplied through GIT_ASKPASS. */
export function remoteUrlFor(
  host: Pick<FactoryGitHubHost, 'webUrl'>,
  owner: string,
  repo: string,
): string {
  for (const segment of [owner, repo]) {
    if (!SEGMENT.test(segment) || segment === '.' || segment === '..') {
      throw new InvalidGitRefError('path');
    }
  }
  const base = host.webUrl.endsWith('/') ? host.webUrl : `${host.webUrl}/`;
  return new URL(`${owner}/${repo}.git`, base).toString();
}
