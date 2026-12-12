import { createPathMatcher } from '../../ingestion/utils/create-path-matcher';
import { SECRET_FILENAME_PATTERNS } from '../../ingestion/constants/secret-filename-patterns';

const secretNames = createPathMatcher(SECRET_FILENAME_PATTERNS);

/** Hidden folders and folders named like secrets are neither listed nor enterable. */
export function isHiddenOrSecretFolder(name: string): boolean {
  return name.startsWith('.') || secretNames.matches(name, true);
}
