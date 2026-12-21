import { FACTORY_COMMENT_MARKER } from '../constants/factory-comment-marker';
import { formatIssueComment, isFactoryComment } from './format-issue-comment';

describe('formatIssueComment', () => {
  it('marks the comment as the factory’s own', () => {
    const comment = formatIssueComment('Which page do you mean?');

    expect(comment).toContain('Which page do you mean?');
    expect(comment.endsWith(FACTORY_COMMENT_MARKER)).toBe(true);
    expect(isFactoryComment(comment)).toBe(true);
    expect(isFactoryComment('a human wrote this')).toBe(false);
  });

  it('keeps an @mention from notifying anyone', () => {
    const comment = formatIssueComment(
      'Please ask @someone-else and @team/core',
    );

    expect(comment).not.toMatch(/@[A-Za-z]/);
    expect(comment).toContain('@\u200bsomeone-else');
  });

  it('caps a very long text', () => {
    const comment = formatIssueComment('x'.repeat(5000));

    expect(comment.length).toBeLessThan(2100);
    expect(comment).toContain('…');
  });
});
