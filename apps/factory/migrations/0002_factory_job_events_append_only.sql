-- Job events are history: rows are only ever inserted (deletes come from the job's cascade).
CREATE FUNCTION "factory_job_events_refuse_update"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'factory_job_events is append-only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "factory_job_events_append_only"
BEFORE UPDATE ON "factory_job_events"
FOR EACH ROW EXECUTE FUNCTION "factory_job_events_refuse_update"();