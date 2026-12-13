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
    'applies the other built-in exclusions, secret names, and custom patterns to %s',
    (kind) => {
      const custom = new ExclusionPolicyService(
        testConfig({ INGEST_EXCLUDE_PATTERNS: 'drafts' }),
      );

      expect(policy.reasonToExclude('logo.png', false, [], kind)).toBe(
        'excluded-path',
      );
      expect(policy.reasonToExclude('node_modules', true, [], kind)).toBe(
        'excluded-path',
      );
      expect(policy.reasonToExclude('.env', false, [], kind)).toBe(
        'secret-filename',
      );
      expect(custom.reasonToExclude('drafts', true, [], kind)).toBe(
        'custom-exclusion',
      );
    },
  );

  it('still reports a secret-named PDF as a secret filename', () => {
    expect(
      policy.reasonToExclude('.env.pdf', false, [], 'document_collection'),
    ).toBe('secret-filename');
  });
});
