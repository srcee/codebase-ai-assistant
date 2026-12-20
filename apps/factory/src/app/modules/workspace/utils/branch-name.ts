import { InvalidGitRefError } from '../errors/invalid-git-ref.error';

const SAFE_BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,254}$/;

/** Rejects names git would read as options or revision syntax. */
export function assertSafeBranch(branch: string): string {
  if (
    !SAFE_BRANCH.test(branch) ||
    branch.includes('..') ||
    branch.includes('//') ||
    branch.endsWith('/') ||
    branch.endsWith('.') ||
    branch.endsWith('.lock')
  ) {
    throw new InvalidGitRefError('branch');
  }
  return branch;
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

export function jobBranchName(issueNumber: number, title: string): string {
  const slug = slugify(title);
  return `factory/${issueNumber}${slug ? `-${slug}` : ''}`;
}
