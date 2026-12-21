import { z } from 'zod';

export const reviewSchema = z.object({
  verdict: z.enum(['PASS', 'CHANGES']),
  summary: z.string().min(1).max(3000),
  findings: z
    .array(
      z.object({
        severity: z.enum(['blocker', 'major', 'minor']),
        path: z.string().max(300).optional(),
        line: z.number().int().positive().optional(),
        title: z.string().min(1).max(300),
        detail: z.string().max(3000).default(''),
      }),
    )
    .max(25)
    .default([]),
});

export type ReviewResult = z.infer<typeof reviewSchema>;

export function renderReview(review: ReviewResult): string {
  const findings = review.findings.map((finding) => {
    const where = finding.path
      ? ` (${finding.path}${finding.line ? `:${finding.line}` : ''})`
      : '';
    return `- **${finding.severity}** ${finding.title}${where}${finding.detail ? `\n  ${finding.detail}` : ''}`;
  });
  return `## ${review.verdict}\n\n${review.summary}\n${findings.length ? `\n${findings.join('\n')}\n` : ''}`;
}
