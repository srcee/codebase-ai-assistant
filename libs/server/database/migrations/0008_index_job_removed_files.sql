CREATE TABLE "index_job_removed_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"relative_path" text NOT NULL,
	CONSTRAINT "index_job_removed_files_job_path_key" UNIQUE("job_id","relative_path")
);
--> statement-breakpoint
ALTER TABLE "index_job_removed_files" ADD CONSTRAINT "index_job_removed_files_job_id_index_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."index_jobs"("id") ON DELETE cascade ON UPDATE no action;