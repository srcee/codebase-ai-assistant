import { z } from 'zod';

export const gitHubIssueWireSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  state: z.string().optional(),
  user: z.object({ login: z.string().optional() }).nullish(),
  labels: z
    .array(z.union([z.string(), z.object({ name: z.string().optional() })]))
    .optional(),
  updated_at: z.string(),
  body: z.string().nullish(),
  pull_request: z.unknown().optional(),
});

export const gitHubIssuesWireSchema = z.array(gitHubIssueWireSchema);

export type GitHubIssueWire = z.infer<typeof gitHubIssueWireSchema>;
