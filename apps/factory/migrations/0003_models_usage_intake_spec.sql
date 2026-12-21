CREATE TABLE "factory_role_models" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" text NOT NULL,
	"role" text NOT NULL,
	"connection_id" text NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "factory_role_models_role_check" CHECK ("factory_role_models"."role" in ('intake', 'spec_writer', 'builder', 'reviewer_code', 'reviewer_security', 'reviewer_ux', 'reviewer_ui', 'approver'))
);
--> statement-breakpoint
CREATE TABLE "factory_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" text NOT NULL,
	"job_id" uuid,
	"round" integer,
	"role" text NOT NULL,
	"connection_id" text NOT NULL,
	"model" text NOT NULL,
	"runtime" text,
	"prompt_version" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cache_read_tokens" integer DEFAULT 0 NOT NULL,
	"cache_write_tokens" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer NOT NULL,
	"outcome" text NOT NULL,
	"cost" numeric(12, 6) NOT NULL,
	"cost_estimated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "factory_usage_role_check" CHECK ("factory_usage"."role" in ('intake', 'spec_writer', 'builder', 'reviewer_code', 'reviewer_security', 'reviewer_ux', 'reviewer_ui', 'approver')),
	CONSTRAINT "factory_usage_outcome_check" CHECK ("factory_usage"."outcome" in ('ok', 'error', 'rate_limited'))
);
--> statement-breakpoint
ALTER TABLE "factory_artifacts" DROP CONSTRAINT "factory_artifacts_kind_check";--> statement-breakpoint
ALTER TABLE "factory_artifacts" DROP CONSTRAINT "factory_artifacts_verdict_check";--> statement-breakpoint
ALTER TABLE "factory_job_events" DROP CONSTRAINT "factory_job_events_wait_reason_check";--> statement-breakpoint
ALTER TABLE "factory_jobs" DROP CONSTRAINT "factory_jobs_wait_reason_check";--> statement-breakpoint
ALTER TABLE "factory_artifacts" ADD COLUMN "evidence_paths" jsonb;--> statement-breakpoint
ALTER TABLE "factory_artifacts" ADD COLUMN "files_likely_touched" jsonb;--> statement-breakpoint
ALTER TABLE "factory_jobs" ADD COLUMN "run_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD COLUMN "default_connection_id" text;--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD COLUMN "default_model" text;--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD COLUMN "budget_usd" numeric(12, 6);--> statement-breakpoint
ALTER TABLE "factory_project_settings" ADD COLUMN "auto_start" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "factory_role_models" ADD CONSTRAINT "factory_role_models_project_id_factory_projects_assistant_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."factory_projects"("assistant_project_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "factory_usage" ADD CONSTRAINT "factory_usage_job_id_factory_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."factory_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "factory_role_models_project_role_key" ON "factory_role_models" USING btree ("project_id","role");--> statement-breakpoint
CREATE INDEX "factory_usage_job_idx" ON "factory_usage" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "factory_usage_project_idx" ON "factory_usage" USING btree ("project_id","created_at");--> statement-breakpoint
ALTER TABLE "factory_artifacts" ADD CONSTRAINT "factory_artifacts_kind_check" CHECK ("factory_artifacts"."kind" in ('checks', 'intake', 'spec'));--> statement-breakpoint
ALTER TABLE "factory_artifacts" ADD CONSTRAINT "factory_artifacts_verdict_check" CHECK ("factory_artifacts"."verdict" is null or "factory_artifacts"."verdict" in ('pass', 'fail', 'error', 'ACCEPT', 'NEEDS_INFO', 'REJECT'));--> statement-breakpoint
ALTER TABLE "factory_job_events" ADD CONSTRAINT "factory_job_events_wait_reason_check" CHECK ("factory_job_events"."wait_reason" is null or "factory_job_events"."wait_reason" in ('waiting_for_slot', 'awaiting_run', 'waiting_for_gate_slot', 'provider_rate_limited', 'provider_unavailable', 'budget_reached', 'awaiting_author', 'awaiting_merge', 'round_limit', 'project_not_public', 'paused_by_human'));--> statement-breakpoint
ALTER TABLE "factory_jobs" ADD CONSTRAINT "factory_jobs_wait_reason_check" CHECK ("factory_jobs"."wait_reason" is null or "factory_jobs"."wait_reason" in ('waiting_for_slot', 'awaiting_run', 'waiting_for_gate_slot', 'provider_rate_limited', 'provider_unavailable', 'budget_reached', 'awaiting_author', 'awaiting_merge', 'round_limit', 'project_not_public', 'paused_by_human'));