import { renderReview, reviewSchema } from './review-result';

describe('review results', () => {
  it('accepts a pass with no findings and defaults the list', () => {
    expect(
      reviewSchema.parse({ verdict: 'PASS', summary: 'Looks good' }),
    ).toEqual({
      verdict: 'PASS',
      summary: 'Looks good',
      findings: [],
    });
  });

  it.each([
    [{ verdict: 'MAYBE', summary: 's' }],
    [{ verdict: 'PASS' }],
    [
      {
        verdict: 'CHANGES',
        summary: 's',
        findings: [{ severity: 'huge', title: 't' }],
      },
    ],
    [{ verdict: 'CHANGES', summary: 's', findings: [{ severity: 'minor' }] }],
  ])('rejects %j', (value) => {
    expect(reviewSchema.safeParse(value).success).toBe(false);
  });

  it('renders the verdict, the summary, and each finding with its place', () => {
    const text = renderReview(
      reviewSchema.parse({
        verdict: 'CHANGES',
        summary: 'Fix two things.',
        findings: [
          {
            severity: 'blocker',
            title: 'SQL injection',
            path: 'src/db.ts',
            line: 12,
            detail: 'Use parameters.',
          },
          { severity: 'minor', title: 'Naming' },
        ],
      }),
    );

    expect(text).toContain('## CHANGES');
    expect(text).toContain(
      '- **blocker** SQL injection (src/db.ts:12)\n  Use parameters.',
    );
    expect(text).toContain('- **minor** Naming');
  });
});
