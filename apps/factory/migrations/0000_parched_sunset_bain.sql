CREATE TABLE "factory_projects" (
	"assistant_project_id" text PRIMARY KEY NOT NULL,
	"host_id" text NOT NULL,
	"owner" text NOT NULL,
	"repo" text NOT NULL,
	"base_branch" text NOT NULL,
	"label" text DEFAULT 'factory' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "factory_projects_owner_check" CHECK (length(trim("factory_projects"."owner")) > 0),
	CONSTRAINT "factory_projects_repo_check" CHECK (length(trim("factory_projects"."repo")) > 0),
	CONSTRAINT "factory_projects_branch_check" CHECK (length(trim("factory_projects"."base_branch")) > 0),
	CONSTRAINT "factory_projects_label_check" CHECK (length(trim("factory_projects"."label")) > 0)
);
