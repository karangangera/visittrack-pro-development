CREATE INDEX "visittrack_companies_owner_archive_priority" ON "visittrack_companies" USING btree ("user_id","is_archived","priority");--> statement-breakpoint
CREATE INDEX "visittrack_punch_owner_punch_in" ON "visittrack_punch_records" USING btree ("user_id","punch_in");--> statement-breakpoint
CREATE INDEX "visittrack_punch_owner_company_punch_in" ON "visittrack_punch_records" USING btree ("user_id","company_id","punch_in");--> statement-breakpoint
CREATE INDEX "visittrack_punch_status_date" ON "visittrack_punch_records" USING btree ("status","date_ist");