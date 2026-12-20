CREATE TABLE "factory_artifacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"round_id" uuid,
	"kind" text NOT NULL,
	"verdict" text,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "factory_artifacts_kind_check" CHECK ("factory_artifacts"."kind" in ('checks')),
	CONSTRAINT "factory_artifacts_verdict_check" CHECK ("factory_artifacts"."verdict" is null or "factory_artifacts"."verdict" in ('pass', 'fail', 'error'))
);
--> statement-breakpoint
CREATE TABLE "factory_job_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"wait_reason" text,
	"actor" text NOT NULL,
	"reason_code" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "factory_job_events_from_status_check" CHECK ("factory_job_events"."from_status" is null or "factory_job_events"."from_status" in ('queued', 'intake', 'needs_info', 'spec', 'build', 'gate', 'review', 'approve', 'awaiting_merge', 'needs_human', 'merged', 'closed', 'rejected', 'failed', 'paused')),
	CONSTRAINT "factory_job_events_to_status_check" CHECK ("factory_job_events"."to_status" in ('queued', 'intake', 'needs_info', 'spec', 'build', 'gate', 'review', 'approve', 'awaiting_merge', 'needs_human', 'merged', 'closed', 'rejected', 'failed', 'paused')),
	CONSTRAINT "factory_job_events_wait_reason_check" CHECK ("factory_job_events"."wait_reason" is null or "factory_job_events"."wait_reason" in ('waiting_for_slot', 'waiting_for_gate_slot', 'provider_rate_limited', 'provider_unavailable', 'budget_reached', 'awaiting_author', 'awaiting_merge', 'round_limit', 'project_not_public', 'paused_by_human')),
	CONSTRAINT "factory_job_events_actor_check" CHECK ("factory_job_events"."actor" in ('human', 'system', 'intake', 'spec_writer', 'builder', 'reviewer_code', 'reviewer_security', 'reviewer_ux', 'reviewer_ui', 'approver')),
	CONSTRAINT "factory_job_events_reason_code_check" CHECK (length(trim("factory_job_events"."reason_code")) > 0)
);
--> statement-breakpoint
CREATE TABLE "factory_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" text NOT NULL,
	"issue_number" integer NOT NULL,
	"issue_title" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"wait_reason" text,
	"risk" text,
	"surfaces" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"branch" text,
	"worktree_path" text,
	"pr_number" integer,
	"settings_snapshot" jsonb,
	"disk_usage_bytes" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "factory_jobs_status_check" CHECK ("factory_jobs"."status" in ('queued', 'intake', 'needs_info', 'spec', 'build', 'gate', 'review', 'approve', 'awaiting_merge', 'needs_human', 'merged', 'closed', 'rejected', 'failed', 'paused')),
	CONSTRAINT "factory_jobs_wait_reason_check" CHECK ("factory_jobs"."wait_reason" is null or "factory_jobs"."wait_reason" in ('waiting_for_slot', 'waiting_for_gate_slot', 'provider_rate_limited', 'provider_unavailable', 'budget_reached', 'awaiting_author', 'awaiting_merge', 'round_limit', 'project_not_public', 'paused_by_human')),
	CONSTRAINT "factory_jobs_wait_reason_required_check" CHECK ("factory_jobs"."status" not in ('queued', 'needs_info', 'awaiting_merge', 'needs_human', 'paused') or "factory_jobs"."wait_reason" is not null),
	CONSTRAINT "factory_jobs_terminal_wait_reason_check" CHECK ("factory_jobs"."status" not in ('merged', 'closed', 'rejected', 'failed') or "factory_jobs"."wait_reason" is null),
	CONSTRAINT "factory_jobs_risk_check" CHECK ("factory_jobs"."risk" is null or "factory_jobs"."risk" in ('low', 'medium', 'high')),
	CONSTRAINT "factory_jobs_issue_number_check" CHECK ("factory_jobs"."issue_number" > 0)
);
--> statement-breakpoint
CREATE TABLE "factory_project_settings" (
	"assistant_project_id" text PRIMARY KEY NOT NULL,
	"concurrency" integer DEFAULT 1 NOT NULL,
	"checks_command" text DEFAULT '' NOT NULL,
	"check_timeout_seconds" integer DEFAULT 900 NOT NULL,
	"check_environment" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"protected_paths" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"worktree_retention_hours" integer DEFAULT 24 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "factory_project_settings_concurrency_check" CHECK ("factory_project_settings"."concurrency" between 1 and 16),
	CONSTRAINT "factory_project_settings_timeout_check" CHECK ("factory_project_settings"."check_timeout_seconds" between 10 and 7200),
	CONSTRAINT "factory_project_settings_retention_check" CHECK ("factory_project_settings"."worktree_retention_hours" between 0 and 720)
);
--> statement-breakpoint
CREATE TABLE "factory_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"round_number" integer NOT NULL,
	"gate_result" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "factory_rounds_gate_result_check" CHECK ("factory_rounds"."gate_result" is null or "factory_rounds"."gate_result" in ('pass', 'fail', 'error')),
	CONSTRAINT "factory_rounds_round_number_check" CHECK ("factory_rounds"."round_number" > 0)
);
--> statement-breakpoint
ALTER TABLE "factory_artifacts" ADD CONSTRAINT "factory_artifacts_job_id_factory_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."factory_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "factory_artifacts" ADD CONSTRAINT "factory_artifacts_round_id_factory_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."factory_rounds"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "factory_job_events" ADD CONSTRAINT "factory_job_events_job_id_factory_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."factory_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD CONSTRAINT "factory_project_settings_project_fk" FOREIGN KEY ("assistant_project_id") REFERENCES "public"."factory_projects"("assistant_project_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "factory_rounds" ADD CONSTRAINT "factory_rounds_job_id_factory_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."factory_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "factory_artifacts_job_idx" ON "factory_artifacts" USING btree ("job_id","created_at");--> statement-breakpoint
CREATE INDEX "factory_job_events_job_idx" ON "factory_job_events" USING btree ("job_id","created_at");--> statement-breakpoint
CREATE INDEX "factory_jobs_project_idx" ON "factory_jobs" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "factory_jobs_one_active_per_issue_key" ON "factory_jobs" USING btree ("project_id","issue_number") WHERE "factory_jobs"."status" not in ('merged', 'closed', 'rejected', 'failed');--> statement-breakpoint
CREATE UNIQUE INDEX "factory_rounds_job_round_key" ON "factory_rounds" USING btree ("job_id","round_number");