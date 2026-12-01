CREATE TABLE "pledge_registry" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"operator_id" text NOT NULL,
	"record_id" text,
	"weight_g" double precision NOT NULL,
	"piece_type" text NOT NULL,
	"fingerprint" jsonb NOT NULL,
	"consent" boolean NOT NULL,
	"released_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "join_code_hash" text;--> statement-breakpoint
ALTER TABLE "pledge_registry" ADD CONSTRAINT "pledge_registry_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pledge_registry" ADD CONSTRAINT "pledge_registry_operator_id_operators_id_fk" FOREIGN KEY ("operator_id") REFERENCES "public"."operators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pledge_registry_type_weight_idx" ON "pledge_registry" USING btree ("piece_type","weight_g");--> statement-breakpoint
-- Demo orgs get public demo join codes (shown on /demo for judges): sha256 hex of the uppercase code.
UPDATE "orgs" SET "join_code_hash" = encode(sha256(convert_to('KUNDANVI-DEMO', 'UTF8')), 'hex') WHERE "id" = 'org_demo_kundanvi';--> statement-breakpoint
UPDATE "orgs" SET "join_code_hash" = encode(sha256(convert_to('LENDER-A-DEMO', 'UTF8')), 'hex') WHERE "id" = 'org_demo_lender_a';--> statement-breakpoint
UPDATE "orgs" SET "join_code_hash" = encode(sha256(convert_to('LENDER-B-DEMO', 'UTF8')), 'hex') WHERE "id" = 'org_demo_lender_b';
