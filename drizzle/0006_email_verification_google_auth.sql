CREATE TABLE "visittrack_email_verification_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pending_registration_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visittrack_pending_registrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"password_hash" text NOT NULL,
	"flow_token_hash" text NOT NULL,
	"last_code_sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visittrack_pending_registrations_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "email_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD COLUMN "google_sub" text;--> statement-breakpoint
ALTER TABLE "visittrack_email_verification_codes" ADD CONSTRAINT "visittrack_email_verification_codes_pending_registration_id_visittrack_pending_registrations_id_fk" FOREIGN KEY ("pending_registration_id") REFERENCES "public"."visittrack_pending_registrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visittrack_verification_codes_pending" ON "visittrack_email_verification_codes" USING btree ("pending_registration_id","created_at");--> statement-breakpoint
CREATE INDEX "visittrack_pending_flow_token" ON "visittrack_pending_registrations" USING btree ("flow_token_hash");--> statement-breakpoint
ALTER TABLE "visittrack_users" ADD CONSTRAINT "visittrack_users_google_sub_unique" UNIQUE("google_sub");