CREATE TABLE "visittrack_email_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"to_email" text NOT NULL,
	"subject" text NOT NULL,
	"template_key" text,
	"status" text NOT NULL,
	"error_message" text,
	"metadata_json" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_password_resets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"request_ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "alternate_phone" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "avatar_data_url" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "date_of_birth" date;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "gender" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "address_line_1" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "address_line_2" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "state" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "pincode" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "company_name" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "designation" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "bio" text;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "must_change_password" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "deleted_reason" text;--> statement-breakpoint
ALTER TABLE "visittrack_password_resets" ADD CONSTRAINT "visittrack_password_resets_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visittrack_email_logs_created" ON "visittrack_email_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "visittrack_password_resets_token" ON "visittrack_password_resets" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "visittrack_password_resets_user" ON "visittrack_password_resets" USING btree ("user_id","created_at");