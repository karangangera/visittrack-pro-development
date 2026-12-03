ALTER TABLE "visittrack_companies" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visittrack_companies" ADD COLUMN "deleted_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "visittrack_plans" ADD COLUMN "monthly_discount_inr" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "visittrack_companies_owner_deleted" ON "visittrack_companies" USING btree ("user_id","deleted_at");