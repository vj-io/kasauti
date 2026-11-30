-- Records are append-only: a new version is a new row; nothing is ever changed or removed.
CREATE FUNCTION kasauti_records_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'records are append-only: % rejected', TG_OP USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER records_append_only BEFORE UPDATE OR DELETE ON "records"
  FOR EACH ROW EXECUTE FUNCTION kasauti_records_append_only();
--> statement-breakpoint
CREATE TRIGGER records_no_truncate BEFORE TRUNCATE ON "records"
  FOR EACH STATEMENT EXECUTE FUNCTION kasauti_records_append_only();
--> statement-breakpoint
-- Demo organisations (ARCHITECTURE §4). Fixed ids so demo links stay stable across resets.
INSERT INTO "orgs" ("id", "name", "kind") VALUES
  ('org_demo_kundanvi', 'Kundanvi Jewels (demo)', 'jeweller'),
  ('org_demo_lender_a', 'Lender A — Co-op Bank (demo)', 'lender'),
  ('org_demo_lender_b', 'Lender B — NBFC (demo)', 'lender')
ON CONFLICT DO NOTHING;
