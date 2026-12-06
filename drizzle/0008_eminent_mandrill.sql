CREATE TABLE "visittrack_trial_eligibility" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email_hash" text NOT NULL,
	"google_sub_hash" text,
	"trial_consumed_at" timestamp with time zone,
	"deletion_count" integer DEFAULT 0 NOT NULL,
	"last_deleted_at" timestamp with time zone,
	"last_deleted_scope" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visittrack_trial_eligibility_email_hash_unique" UNIQUE("email_hash"),
	CONSTRAINT "visittrack_trial_eligibility_google_sub_hash_unique" UNIQUE("google_sub_hash")
);
--> statement-breakpoint
ALTER TABLE "visittrack_payments" DROP CONSTRAINT "visittrack_payments_user_id_visittrack_users_id_fk";
--> statement-breakpoint
ALTER TABLE "visittrack_payments" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "visittrack_payments" ADD COLUMN "deleted_account_ref" text;--> statement-breakpoint
ALTER TABLE "visittrack_payments" ADD COLUMN "retained_payer_label" text;--> statement-breakpoint
ALTER TABLE "visittrack_payments" ADD CONSTRAINT "visittrack_payments_user_id_visittrack_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."visittrack_users"("id") ON DELETE set null ON UPDATE no action;