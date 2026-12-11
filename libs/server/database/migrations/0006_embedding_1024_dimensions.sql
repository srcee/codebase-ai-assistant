-- Existing 768-dimension vectors cannot be cast; the changed embedding model re-indexes every source.
DELETE FROM "chunks";--> statement-breakpoint
ALTER TABLE "chunks" ALTER COLUMN "embedding" SET DATA TYPE vector(1024);