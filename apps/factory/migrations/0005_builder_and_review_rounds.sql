ALTER TABLE "factory_artifacts" DROP CONSTRAINT "factory_artifacts_kind_check";--> statement-breakpoint
ALTER TABLE "factory_artifacts" DROP CONSTRAINT "factory_artifacts_verdict_check";--> statement-breakpoint
ALTER TABLE "factory_job_events" DROP CONSTRAINT "factory_job_events_wait_reason_check";--> statement-breakpoint
ALTER TABLE "factory_jobs" DROP CONSTRAINT "factory_jobs_wait_reason_check";--> statement-breakpoint
ALTER TABLE "factory_jobs" ADD COLUMN "pr_node_id" text;--> statement-breakpoint
ALTER TABLE "factory_jobs" ADD COLUMN "round_limit" integer;--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD COLUMN "max_rounds" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD COLUMN "review_security" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD COLUMN "review_ux" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD COLUMN "review_ui" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD COLUMN "builder_runtime" text;--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD COLUMN "runtime_timeout_seconds" integer DEFAULT 1800 NOT NULL;--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD COLUMN "runtime_max_turns" integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE "factory_rounds" ADD COLUMN "trigger" text DEFAULT 'initial' NOT NULL;--> statement-breakpoint
ALTER TABLE "factory_rounds" ADD COLUMN "builder_exit" text;--> statement-breakpoint
ALTER TABLE "factory_rounds" ADD COLUMN "head_sha" text;--> statement-breakpoint
ALTER TABLE "factory_rounds" ADD COLUMN "changed_paths" jsonb;--> statement-breakpoint
ALTER TABLE "factory_rounds" ADD COLUMN "diff_stats" jsonb;--> statement-breakpoint
ALTER TABLE "factory_artifacts" ADD CONSTRAINT "factory_artifacts_kind_check" CHECK ("factory_artifacts"."kind" in ('checks', 'intake', 'spec', 'build_notes', 'review_code', 'review_security', 'review_ux', 'review_ui'));--> statement-breakpoint
ALTER TABLE "factory_artifacts" ADD CONSTRAINT "factory_artifacts_verdict_check" CHECK ("factory_artifacts"."verdict" is null or "factory_artifacts"."verdict" in ('pass', 'fail', 'error', 'ACCEPT', 'NEEDS_INFO', 'REJECT', 'PASS', 'CHANGES'));--> statement-breakpoint
ALTER TABLE "factory_job_events" ADD CONSTRAINT "factory_job_events_wait_reason_check" CHECK ("factory_job_events"."wait_reason" is null or "factory_job_events"."wait_reason" in ('waiting_for_slot', 'awaiting_run', 'waiting_for_gate_slot', 'provider_rate_limited', 'provider_unavailable', 'budget_reached', 'awaiting_author', 'awaiting_merge', 'round_limit', 'project_not_public', 'paused_by_human', 'runtime_limit', 'runner_unavailable'));--> statement-breakpoint
ALTER TABLE "factory_jobs" ADD CONSTRAINT "factory_jobs_wait_reason_check" CHECK ("factory_jobs"."wait_reason" is null or "factory_jobs"."wait_reason" in ('waiting_for_slot', 'awaiting_run', 'waiting_for_gate_slot', 'provider_rate_limited', 'provider_unavailable', 'budget_reached', 'awaiting_author', 'awaiting_merge', 'round_limit', 'project_not_public', 'paused_by_human', 'runtime_limit', 'runner_unavailable'));--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD CONSTRAINT "factory_project_settings_max_rounds_check" CHECK ("factory_project_settings"."max_rounds" between 1 and 10);--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD CONSTRAINT "factory_project_settings_builder_runtime_check" CHECK ("factory_project_settings"."builder_runtime" is null or "factory_project_settings"."builder_runtime" in ('claude-code', 'codex'));--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD CONSTRAINT "factory_project_settings_runtime_timeout_check" CHECK ("factory_project_settings"."runtime_timeout_seconds" between 300 and 7200);--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD CONSTRAINT "factory_project_settings_runtime_max_turns_check" CHECK ("factory_project_settings"."runtime_max_turns" between 5 and 200);--> statement-breakpoint
ALTER TABLE "factory_rounds" ADD CONSTRAINT "factory_rounds_trigger_check" CHECK ("factory_rounds"."trigger" in ('initial', 'gate_failed', 'changes', 'conflict', 'human'));--> statement-breakpoint
ALTER TABLE "factory_rounds" ADD CONSTRAINT "factory_rounds_builder_exit_check" CHECK ("factory_rounds"."builder_exit" is null or "factory_rounds"."builder_exit" in ('completed', 'max_turns', 'timeout', 'error', 'policy_violation'));