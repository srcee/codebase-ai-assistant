import { z } from 'zod';

export const gitHubTimelineWireSchema = z.array(
  z.object({
    event: z.string().optional(),
    actor: z.object({ login: z.string().optional() }).nullish(),
    label: z.object({ name: z.string().optional() }).nullish(),
  }),
);

export const gitHubPermissionWireSchema = z.object({
  permission: z.string().optional(),
  role_name: z.string().optional(),
});
