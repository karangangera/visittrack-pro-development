ALTER TYPE "public"."visittrack_role" ADD VALUE 'SUB_ADMIN' BEFORE 'SUPER_ADMIN';--> statement-breakpoint
CREATE TABLE "visittrack_announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"target_plan_code" text,
	"send_email" boolean DEFAULT false NOT NULL,
	"created_by_email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"actor_email" text NOT NULL,
	"actor_role" text NOT NULL,
	"action" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"details_json" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_conversion_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"file_type" text NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"status" text NOT NULL,
	"sheet_count" integer DEFAULT 0 NOT NULL,
	"error_reason" text,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_coupons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"description" text,
	"discount_type" text DEFAULT 'PERCENT' NOT NULL,
	"discount_value" integer NOT NULL,
	"valid_from" timestamp with time zone,
	"valid_until" timestamp with time zone,
	"usage_limit" integer,
	"used_count" integer DEFAULT 0 NOT NULL,
	"applicable_plan_codes" text DEFAULT '["PLUS","PRO"]' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visittrack_coupons_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "visittrack_email_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"subject" text NOT NULL,
	"body_text" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visittrack_email_templates_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "visittrack_error_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"severity" text DEFAULT 'ERROR' NOT NULL,
	"message" text NOT NULL,
	"context_json" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_features" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"value_type" text DEFAULT 'BOOLEAN' NOT NULL,
	"category" text DEFAULT 'Core' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visittrack_features_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "visittrack_follow_ups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"title" text NOT NULL,
	"notes" text,
	"due_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"reminder_sent_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_login_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"category" text DEFAULT 'SYSTEM' NOT NULL,
	"link_url" text,
	"is_read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"plan_id" uuid,
	"coupon_id" uuid,
	"billing_cycle" text DEFAULT 'MONTHLY' NOT NULL,
	"amount_inr" integer NOT NULL,
	"discount_inr" integer DEFAULT 0 NOT NULL,
	"final_amount_inr" integer NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"provider" text DEFAULT 'RAZORPAY' NOT NULL,
	"razorpay_order_id" text,
	"razorpay_payment_id" text,
	"razorpay_signature" text,
	"status" text DEFAULT 'CREATED' NOT NULL,
	"invoice_number" text,
	"failure_reason" text,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visittrack_payments_invoice_number_unique" UNIQUE("invoice_number")
);
--> statement-breakpoint
CREATE TABLE "visittrack_plan_features" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"feature_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"limit_value" integer,
	"tier_value" text,
	"display_value" text DEFAULT 'No' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"monthly_price_inr" integer DEFAULT 0 NOT NULL,
	"yearly_price_inr" integer DEFAULT 0 NOT NULL,
	"yearly_discount_pct" integer DEFAULT 17 NOT NULL,
	"trial_days" integer DEFAULT 60 NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_highlighted" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visittrack_plans_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "visittrack_platform_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_support_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"author_id" uuid,
	"author_role" text NOT NULL,
	"author_name" text NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_support_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"category" text DEFAULT 'GENERAL' NOT NULL,
	"priority" text DEFAULT 'NORMAL' NOT NULL,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_team_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "visittrack_punch_records" ADD COLUMN "detailed_notes" text;--> statement-breakpoint
ALTER TABLE "visittrack_punch_records" ADD COLUMN "attachment_data_url" text;--> statement-breakpoint
ALTER TABLE "visittrack_punch_records" ADD COLUMN "attachment_name" text;--> statement-breakpoint
ALTER TABLE "visittrack_subscriptions" ADD COLUMN "plan_id" uuid;--> statement-breakpoint
ALTER TABLE "visittrack_subscriptions" ADD COLUMN "billing_cycle" text DEFAULT 'TRIAL' NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_subscriptions" ADD COLUMN "auto_renew" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_subscriptions" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visittrack_subscriptions" ADD COLUMN "reminder_3d_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visittrack_subscriptions" ADD COLUMN "reminder_1d_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "permissions_json" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "team_owner_id" uuid;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "preferred_language" text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "preferred_theme" text DEFAULT 'light' NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "notify_email_reminders" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "notify_in_app" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "notify_billing_alerts" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "brand_logo_data_url" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "last_login_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visittrack_audit_logs" ADD CONSTRAINT "visittrack_audit_logs_actor_id_visittrack_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."visittrack_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_conversion_logs" ADD CONSTRAINT "visittrack_conversion_logs_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_follow_ups" ADD CONSTRAINT "visittrack_follow_ups_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_follow_ups" ADD CONSTRAINT "visittrack_follow_ups_company_id_visittrack_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."visittrack_companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_login_history" ADD CONSTRAINT "visittrack_login_history_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_notifications" ADD CONSTRAINT "visittrack_notifications_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_payments" ADD CONSTRAINT "visittrack_payments_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_payments" ADD CONSTRAINT "visittrack_payments_plan_id_visittrack_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."visittrack_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_payments" ADD CONSTRAINT "visittrack_payments_coupon_id_visittrack_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."visittrack_coupons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_plan_features" ADD CONSTRAINT "visittrack_plan_features_plan_id_visittrack_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."visittrack_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_plan_features" ADD CONSTRAINT "visittrack_plan_features_feature_id_visittrack_features_id_fk" FOREIGN KEY ("feature_id") REFERENCES "public"."visittrack_features"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_support_replies" ADD CONSTRAINT "visittrack_support_replies_ticket_id_visittrack_support_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."visittrack_support_tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_support_replies" ADD CONSTRAINT "visittrack_support_replies_author_id_visittrack_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."visittrack_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_support_tickets" ADD CONSTRAINT "visittrack_support_tickets_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_team_invites" ADD CONSTRAINT "visittrack_team_invites_owner_id_visittrack_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visittrack_audit_created" ON "visittrack_audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "visittrack_conversion_user_created" ON "visittrack_conversion_logs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "visittrack_error_created" ON "visittrack_error_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "visittrack_followups_user_due" ON "visittrack_follow_ups" USING btree ("user_id","status","due_at");--> statement-breakpoint
CREATE INDEX "visittrack_login_history_user" ON "visittrack_login_history" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "visittrack_notifications_user_read" ON "visittrack_notifications" USING btree ("user_id","is_read","created_at");--> statement-breakpoint
CREATE INDEX "visittrack_payments_user" ON "visittrack_payments" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "visittrack_payments_status" ON "visittrack_payments" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "visittrack_plan_feature_unique" ON "visittrack_plan_features" USING btree ("plan_id","feature_id");--> statement-breakpoint
CREATE INDEX "visittrack_tickets_user" ON "visittrack_support_tickets" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "visittrack_team_invites_owner" ON "visittrack_team_invites" USING btree ("owner_id","status");--> statement-breakpoint
ALTER TABLE "visittrack_subscriptions" ADD CONSTRAINT "visittrack_subscriptions_plan_id_visittrack_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."visittrack_plans"("id") ON DELETE set null ON UPDATE no action;