ALTER TABLE "asset_disposals" ADD COLUMN "decision_document_id" text;--> statement-breakpoint
ALTER TABLE "booking_resources" ADD COLUMN "fuel_norm" numeric(4, 1);--> statement-breakpoint
ALTER TABLE "booking_resources" ADD COLUMN "maintenance_due" date;--> statement-breakpoint
ALTER TABLE "booking_resources" ADD COLUMN "inspection_expires" date;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "chief_content_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "director_content_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "record_destructions" ADD COLUMN "decision_document_id" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "seniority_from" date;--> statement-breakpoint
ALTER TABLE "asset_disposals" ADD CONSTRAINT "asset_disposals_decision_document_id_outgoing_documents_id_fk" FOREIGN KEY ("decision_document_id") REFERENCES "public"."outgoing_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_destructions" ADD CONSTRAINT "record_destructions_decision_document_id_outgoing_documents_id_fk" FOREIGN KEY ("decision_document_id") REFERENCES "public"."outgoing_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "asset_disposals_decision_document_id_index" ON "asset_disposals" USING btree ("decision_document_id");--> statement-breakpoint
CREATE INDEX "record_destructions_decision_document_id_index" ON "record_destructions" USING btree ("decision_document_id");--> statement-breakpoint
ALTER TABLE "booking_resources" ADD CONSTRAINT "booking_resources_fuel_norm" CHECK ("booking_resources"."fuel_norm" > 0);