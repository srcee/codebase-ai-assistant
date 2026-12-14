import { Inject, Injectable } from '@nestjs/common';
import type { SourceKind } from '@codebase-ai/contracts';
import { APP_CONFIG, type AppConfig } from '@codebase-ai/server-config';
import {
  BUILT_IN_EXCLUDE_PATTERNS,
  DOCUMENT_READABLE_PATTERNS,
} from '../constants/built-in-exclude-patterns';
import { SECRET_FILENAME_PATTERNS } from '../constants/secret-filename-patterns';
import type { SkipReason } from '../types/skip-reason';
import {
  createPathMatcher,
  type PathMatcher,
} from '../utils/create-path-matcher';
import { isGitignored, type GitignoreLayer } from '../utils/gitignore-layers';

@Injectable()
export class ExclusionPolicyService {
  private readonly builtIn: Readonly<Record<SourceKind, PathMatcher>> = {
    code_repository: createPathMatcher(BUILT_IN_EXCLUDE_PATTERNS),
    document_collection: createPathMatcher(
      BUILT_IN_EXCLUDE_PATTERNS.filter(
        (pattern) => !DOCUMENT_READABLE_PATTERNS.includes(pattern),
      ),
    ),
  };
  private readonly secretNames = createPathMatcher(SECRET_FILENAME_PATTERNS);
  private readonly custom: PathMatcher;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.custom = createPathMatcher(config.ingestion.excludePatterns);
  }

  /**
   * A code repository indexes whatever git would commit, so secret names only apply to document collections.
   * Document collections read the formats in DOCUMENT_READABLE_PATTERNS, which code repositories exclude.
   */
  reasonToExclude(
    relativePath: string,
    isDirectory: boolean,
    gitignoreLayers: readonly GitignoreLayer[],
    kind: SourceKind,
  ): SkipReason | undefined {
    if (
      kind === 'document_collection' &&
      this.secretNames.matches(relativePath, isDirectory)
    ) {
      return 'secret-filename';
    }
    if (this.builtIn[kind].matches(relativePath, isDirectory)) {
      return 'excluded-path';
    }
    if (this.custom.matches(relativePath, isDirectory)) {
      return 'custom-exclusion';
    }
    if (isGitignored(gitignoreLayers, relativePath, isDirectory)) {
      return 'gitignored';
    }
    return undefined;
  }
}
