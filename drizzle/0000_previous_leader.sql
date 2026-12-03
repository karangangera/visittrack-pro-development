CREATE TYPE "public"."visittrack_priority" AS ENUM('HIGH', 'MEDIUM', 'LOW');--> statement-breakpoint
CREATE TYPE "public"."visittrack_role" AS ENUM('FIELD_REP', 'SUPER_ADMIN');--> statement-breakpoint
CREATE TYPE "public"."visittrack_subscription_status" AS ENUM('TRIAL', 'ACTIVE', 'EXPIRED', 'SUSPENDED');--> statement-breakpoint
CREATE TYPE "public"."visittrack_visit_status" AS ENUM('IN_PROGRESS', 'COMPLETED');--> statement-breakpoint
CREATE TABLE "visittrack_companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"contact_person" text,
	"phone" text,
	"address" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"priority" "visittrack_priority" DEFAULT 'MEDIUM' NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_punch_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"date_ist" date NOT NULL,
	"punch_in" timestamp with time zone DEFAULT now() NOT NULL,
	"punch_out" timestamp with time zone,
	"is_on_break" boolean DEFAULT false NOT NULL,
	"break_start" timestamp with time zone,
	"break_seconds" integer DEFAULT 0 NOT NULL,
	"duration_minutes" integer DEFAULT 0 NOT NULL,
	"duration_seconds" integer DEFAULT 0 NOT NULL,
	"status" "visittrack_visit_status" DEFAULT 'IN_PROGRESS' NOT NULL,
	"work_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_subscription_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"action" text NOT NULL,
	"old_expiry" timestamp with time zone,
	"new_expiry" timestamp with time zone,
	"admin_email" text NOT NULL,
	"notes" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"status" "visittrack_subscription_status" DEFAULT 'TRIAL' NOT NULL,
	"trial_start" timestamp with time zone DEFAULT now() NOT NULL,
	"expiry_date" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visittrack_subscriptions_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "visittrack_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"password_hash" text NOT NULL,
	"role" "visittrack_role" DEFAULT 'FIELD_REP' NOT NULL,
	"internal_note" text,
	"streak_days" integer DEFAULT 0 NOT NULL,
	"daily_target" integer DEFAULT 4 NOT NULL,
	"trial_days_left" integer DEFAULT 60 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visittrack_users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "visittrack_companies" ADD CONSTRAINT "visittrack_companies_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_punch_records" ADD CONSTRAINT "visittrack_punch_records_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_punch_records" ADD CONSTRAINT "visittrack_punch_records_company_id_visittrack_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."visittrack_companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_subscription_logs" ADD CONSTRAINT "visittrack_subscription_logs_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visittrack_subscriptions" ADD CONSTRAINT "visittrack_subscriptions_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visittrack_companies_owner_created" ON "visittrack_companies" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "visittrack_punch_owner_date" ON "visittrack_punch_records" USING btree ("user_id","date_ist");--> statement-breakpoint
CREATE UNIQUE INDEX "visittrack_one_active_visit_per_user" ON "visittrack_punch_records" USING btree ("user_id") WHERE status = 'IN_PROGRESS' AND punch_out IS NULL;