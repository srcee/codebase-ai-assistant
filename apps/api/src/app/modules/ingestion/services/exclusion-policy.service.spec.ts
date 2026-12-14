import { testConfig } from '@codebase-ai/server-testing';
import { ExclusionPolicyService } from './exclusion-policy.service';

describe('ExclusionPolicyService', () => {
  const policy = new ExclusionPolicyService(testConfig());

  it('excludes PDFs from code repositories but reads them in document collections', () => {
    expect(
      policy.reasonToExclude('docs/spec.pdf', false, [], 'code_repository'),
    ).toBe('excluded-path');
    expect(
      policy.reasonToExclude('docs/spec.pdf', false, [], 'document_collection'),
    ).toBeUndefined();
  });

  it.each(['code_repository', 'document_collection'] as const)(
    'applies the other built-in exclusions and custom patterns to %s',
    (kind) => {
      const custom = new ExclusionPolicyService(
        testConfig({ INGEST_EXCLUDE_PATTERNS: 'drafts' }),
      );

      expect(policy.reasonToExclude('logo.png', false, [], kind)).toBe(
        'excluded-path',
      );
      expect(policy.reasonToExclude('icons/logo.svg', false, [], kind)).toBe(
        'excluded-path',
      );
      expect(policy.reasonToExclude('.DS_Store', false, [], kind)).toBe(
        'excluded-path',
      );
      expect(policy.reasonToExclude('node_modules', true, [], kind)).toBe(
        'excluded-path',
      );
      expect(custom.reasonToExclude('drafts', true, [], kind)).toBe(
        'custom-exclusion',
      );
    },
  );

  it('indexes committed secret-named files in code repositories', () => {
    for (const path of ['.env.example', '.npmrc', 'keys/id_rsa']) {
      expect(
        policy.reasonToExclude(path, false, [], 'code_repository'),
      ).toBeUndefined();
    }
  });

  it('skips secret-named files in document collections', () => {
    expect(
      policy.reasonToExclude('.env', false, [], 'document_collection'),
    ).toBe('secret-filename');
  });

  it('still reports a secret-named PDF as a secret filename', () => {
    expect(
      policy.reasonToExclude('.env.pdf', false, [], 'document_collection'),
    ).toBe('secret-filename');
  });
});
