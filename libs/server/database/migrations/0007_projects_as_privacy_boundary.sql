ALTER TABLE "sources" DROP CONSTRAINT "sources_document_collection_origin_check";--> statement-breakpoint
ALTER TABLE "sources" DROP CONSTRAINT "sources_privacy_mode_check";--> statement-breakpoint
ALTER TABLE "sources" DROP CONSTRAINT "sources_canonical_path_check";--> statement-breakpoint
UPDATE "sources" SET "origin" = 'folder' WHERE "origin" IS NULL;--> statement-breakpoint
ALTER TABLE "sources" ALTER COLUMN "origin" SET DEFAULT 'folder';--> statement-breakpoint
ALTER TABLE "sources" ALTER COLUMN "origin" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "privacy_mode" text DEFAULT 'local' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "privacy_mode_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_privacy_mode_check" CHECK ("projects"."privacy_mode" in ('local', 'shareable'));--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "project_id" uuid;--> statement-breakpoint
UPDATE "sources" SET "project_id" = (
	SELECT "project_sources"."project_id"
	FROM "project_sources"
	INNER JOIN "projects" ON "projects"."id" = "project_sources"."project_id"
	WHERE "project_sources"."source_id" = "sources"."id"
	ORDER BY "projects"."created_at", "projects"."id"
	LIMIT 1
);--> statement-breakpoint
WITH "orphans" AS (
	SELECT "id" AS "source_id", gen_random_uuid() AS "project_id", "name"
	FROM "sources"
	WHERE "project_id" IS NULL
), "created" AS (
	INSERT INTO "projects" ("id", "name")
	SELECT "project_id", "name" FROM "orphans"
)
UPDATE "sources" SET "project_id" = "orphans"."project_id"
FROM "orphans"
WHERE "sources"."id" = "orphans"."source_id";--> statement-breakpoint
UPDATE "projects" SET "privacy_mode" = 'shareable', "privacy_mode_changed_at" = now()
WHERE EXISTS (
	SELECT 1 FROM "sources" WHERE "sources"."project_id" = "projects"."id"
) AND NOT EXISTS (
	SELECT 1 FROM "sources"
	WHERE "sources"."project_id" = "projects"."id" AND "sources"."privacy_mode" <> 'shareable'
);--> statement-breakpoint
ALTER TABLE "sources" ALTER COLUMN "project_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "sources" ADD CONSTRAINT "sources_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sources_project_idx" ON "sources" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "sources" DROP COLUMN "privacy_mode";--> statement-breakpoint
ALTER TABLE "sources" DROP COLUMN "privacy_mode_changed_at";--> statement-breakpoint
ALTER TABLE "sources" ADD CONSTRAINT "sources_canonical_path_check" CHECK (("sources"."origin" = 'upload') = ("sources"."canonical_path" is null));--> statement-breakpoint
ALTER TABLE "project_sources" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "project_sources" CASCADE;
