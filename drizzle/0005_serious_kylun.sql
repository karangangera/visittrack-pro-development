CREATE TABLE "visittrack_workspace_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"actor_id" uuid,
	"actor_name" text NOT NULL,
	"actor_email" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"details_json" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "visittrack_companies" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "visittrack_companies" ADD COLUMN "created_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "visittrack_companies" ADD COLUMN "updated_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "visittrack_companies" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_follow_ups" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "visittrack_punch_records" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "visittrack_punch_records" ADD COLUMN "approval_status" text DEFAULT 'PENDING' NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_punch_records" ADD COLUMN "approved_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "visittrack_punch_records" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "team_role" text DEFAULT 'FIELD_REP' NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "team_permissions_json" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "team_permission_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_workspace_audit_logs" ADD CONSTRAINT "visittrack_workspace_audit_logs_tenant_id_visittrack_users_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_workspace_audit_logs" ADD CONSTRAINT "visittrack_workspace_audit_logs_actor_id_visittrack_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."visittrack_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visittrack_workspace_audit_tenant_created" ON "visittrack_workspace_audit_logs" USING btree ("tenant_id","created_at");--> statement-breakpoint
ALTER TABLE "visittrack_companies" ADD CONSTRAINT "visittrack_companies_tenant_id_visittrack_users_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_follow_ups" ADD CONSTRAINT "visittrack_follow_ups_tenant_id_visittrack_users_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_punch_records" ADD CONSTRAINT "visittrack_punch_records_tenant_id_visittrack_users_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visittrack_companies_tenant_deleted" ON "visittrack_companies" USING btree ("tenant_id","deleted_at","created_at");--> statement-breakpoint
CREATE INDEX "visittrack_companies_tenant_archive_priority" ON "visittrack_companies" USING btree ("tenant_id","deleted_at","is_archived","priority");--> statement-breakpoint
CREATE INDEX "visittrack_followups_tenant_due" ON "visittrack_follow_ups" USING btree ("tenant_id","status","due_at");--> statement-breakpoint
CREATE INDEX "visittrack_punch_tenant_date" ON "visittrack_punch_records" USING btree ("tenant_id","date_ist");--> statement-breakpoint
UPDATE "visittrack_companies" c SET "tenant_id" = COALESCE(u."team_owner_id", c."user_id"), "created_by_user_id" = COALESCE(c."created_by_user_id", c."user_id") FROM "visittrack_users" u WHERE c."user_id" = u."id" AND c."tenant_id" IS NULL;--> statement-breakpoint
UPDATE "visittrack_punch_records" p SET "tenant_id" = COALESCE(u."team_owner_id", p."user_id") FROM "visittrack_users" u WHERE p."user_id" = u."id" AND p."tenant_id" IS NULL;--> statement-breakpoint
UPDATE "visittrack_follow_ups" f SET "tenant_id" = COALESCE(u."team_owner_id", f."user_id") FROM "visittrack_users" u WHERE f."user_id" = u."id" AND f."tenant_id" IS NULL;