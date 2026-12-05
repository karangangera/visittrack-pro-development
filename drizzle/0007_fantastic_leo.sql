CREATE TABLE "visittrack_tally_correction_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid,
	"document_category" text NOT NULL,
	"corrected_category" text,
	"layout_signature" text NOT NULL,
	"field_corrections_json" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_tally_ledger_mappings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"mapping_kind" text NOT NULL,
	"source_key" text NOT NULL,
	"source_display" text NOT NULL,
	"target_ledger_name" text NOT NULL,
	"tally_group_name" text,
	"voucher_type_hint" text,
	"gstin" text,
	"hsn_sac" text,
	"confirm_count" integer DEFAULT 1 NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_tally_voucher_fingerprints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"fingerprint_hash" text NOT NULL,
	"voucher_type" text NOT NULL,
	"party_name" text NOT NULL,
	"voucher_number" text NOT NULL,
	"voucher_date" text NOT NULL,
	"grand_total" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "visittrack_tally_correction_logs" ADD CONSTRAINT "visittrack_tally_correction_logs_tenant_id_visittrack_users_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_tally_correction_logs" ADD CONSTRAINT "visittrack_tally_correction_logs_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_tally_ledger_mappings" ADD CONSTRAINT "visittrack_tally_ledger_mappings_tenant_id_visittrack_users_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_tally_voucher_fingerprints" ADD CONSTRAINT "visittrack_tally_voucher_fingerprints_tenant_id_visittrack_users_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visittrack_tally_corrections_tenant" ON "visittrack_tally_correction_logs" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "visittrack_tally_mapping_tenant_kind_key" ON "visittrack_tally_ledger_mappings" USING btree ("tenant_id","mapping_kind","source_key");--> statement-breakpoint
CREATE INDEX "visittrack_tally_mapping_tenant_used" ON "visittrack_tally_ledger_mappings" USING btree ("tenant_id","last_used_at");--> statement-breakpoint
CREATE UNIQUE INDEX "visittrack_tally_fp_tenant_hash" ON "visittrack_tally_voucher_fingerprints" USING btree ("tenant_id","fingerprint_hash");--> statement-breakpoint
CREATE INDEX "visittrack_tally_fp_tenant_created" ON "visittrack_tally_voucher_fingerprints" USING btree ("tenant_id","created_at");