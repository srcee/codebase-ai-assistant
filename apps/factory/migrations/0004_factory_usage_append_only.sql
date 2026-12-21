-- The usage ledger is history: rows are only ever inserted.
CREATE FUNCTION "factory_usage_refuse_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'factory_usage is append-only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "factory_usage_append_only"
BEFORE UPDATE OR DELETE ON "factory_usage"
FOR EACH ROW EXECUTE FUNCTION "factory_usage_refuse_change"();