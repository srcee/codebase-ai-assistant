import { jobBranchName, assertSafeBranch } from './branch-name';

describe('jobBranchName', () => {
  it('builds factory/<issue>-<slug> from the title', () => {
    expect(jobBranchName(12, 'Add  the "Search" page!')).toBe(
      'factory/12-add-the-search-page',
    );
  });

  it('caps the slug and drops a trailing dash', () => {
    const branch = jobBranchName(7, `${'word '.repeat(30)}`);

    expect(branch.length).toBeLessThanOrEqual('factory/7-'.length + 40);
    expect(branch.endsWith('-')).toBe(false);
  });

  it('falls back to the issue number when the title has no usable characters', () => {
    expect(jobBranchName(3, '***')).toBe('factory/3');
  });
});

describe('assertSafeBranch', () => {
  it.each(['main', 'release/1.2', 'factory/3-fix'])('accepts %s', (branch) => {
    expect(assertSafeBranch(branch)).toBe(branch);
  });

  it.each([
    '--upload-pack=evil',
    '-b',
    'a..b',
    'a//b',
    'trailing/',
    'ends.lock',
    'with space',
    '',
  ])('rejects %j', (branch) => {
    expect(() => assertSafeBranch(branch)).toThrow('Invalid git branch');
  });
});
