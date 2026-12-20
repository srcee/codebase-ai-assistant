import type { HasDefault, IsPrimaryKey, NotNull } from 'drizzle-orm';
import {
  type PgTimestampBuilderInitial,
  type PgUUIDBuilderInitial,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const id = (): HasDefault<
  IsPrimaryKey<NotNull<PgUUIDBuilderInitial<'id'>>>
> => uuid('id').primaryKey().defaultRandom();

export const createdAt = (): HasDefault<
  NotNull<PgTimestampBuilderInitial<'created_at'>>
> => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
