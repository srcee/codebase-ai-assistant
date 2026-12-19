import { z } from 'zod';

export const gitHubIssuesWireSchema = z.array(
  z.object({
    number: z.number().int(),
    title: z.string(),
    user: z.object({ login: z.string().optional() }).nullish(),
    labels: z
      .array(z.union([z.string(), z.object({ name: z.string().optional() })]))
      .optional(),
    updated_at: z.string(),
    pull_request: z.unknown().optional(),
  }),
);

export type GitHubIssueWire = z.infer<typeof gitHubIssuesWireSchema>[number];
