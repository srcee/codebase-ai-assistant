ALTER TABLE "sources" DROP CONSTRAINT "sources_privacy_mode_check";--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "privacy_mode_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sources" ADD CONSTRAINT "sources_privacy_mode_check" CHECK ("sources"."privacy_mode" in ('local', 'shareable'));