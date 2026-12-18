ALTER TYPE "public"."outgoing_status" ADD VALUE 'CANCELLED';--> statement-breakpoint
CREATE TYPE "public"."asset_class" AS ENUM('FIXED_ASSET', 'TOOL');--> statement-breakpoint
CREATE TYPE "public"."asset_event_action" AS ENUM('RECORDED', 'HANDED_OVER', 'STATUS_CHANGED');--> statement-breakpoint
CREATE TYPE "public"."asset_status" AS ENUM('IN_USE', 'IN_STOCK', 'BROKEN', 'DISPOSED');--> statement-breakpoint
CREATE TYPE "public"."asset_handover_status" AS ENUM('PENDING', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."booking_status" AS ENUM('PENDING', 'CONFIRMED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."booking_resource_kind" AS ENUM('ROOM', 'VEHICLE');--> statement-breakpoint
CREATE TYPE "public"."leave_record_status" AS ENUM('PENDING', 'APPROVED');--> statement-breakpoint
CREATE TYPE "public"."case_file_status" AS ENUM('OPEN', 'CLOSED', 'ARCHIVED');--> statement-breakpoint
CREATE SEQUENCE "public"."asset_handover_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "asset_events" (
	"id" text PRIMARY KEY NOT NULL,
	"asset_id" text NOT NULL,
	"action" "asset_event_action" NOT NULL,
	"from_user_id" text,
	"to_user_id" text,
	"handover_id" text,
	"actor_id" text NOT NULL,
	"note" varchar(1000),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "asset_handover_items" (
	"handover_id" text NOT NULL,
	"asset_id" text NOT NULL,
	"condition" varchar(200) NOT NULL,
	CONSTRAINT "asset_handover_items_handover_id_asset_id_pk" PRIMARY KEY("handover_id","asset_id")
);
--> statement-breakpoint
CREATE TABLE "asset_handovers" (
	"id" text PRIMARY KEY NOT NULL,
	"code" varchar(30) NOT NULL,
	"from_user_id" text NOT NULL,
	"to_user_id" text NOT NULL,
	"to_department_id" text NOT NULL,
	"reason" varchar(500) NOT NULL,
	"status" "asset_handover_status" DEFAULT 'PENDING' NOT NULL,
	"envelope_id" text,
	"created_by_id" text NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_handovers_code_unique" UNIQUE("code"),
	CONSTRAINT "asset_handovers_distinct_parties" CHECK ("asset_handovers"."from_user_id" <> "asset_handovers"."to_user_id"),
	CONSTRAINT "asset_handovers_completed" CHECK (("asset_handovers"."status" = 'COMPLETED') = ("asset_handovers"."completed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "assets" (
	"id" text PRIMARY KEY NOT NULL,
	"code" varchar(30) NOT NULL,
	"name" varchar(200) NOT NULL,
	"category" varchar(100) NOT NULL,
	"serial" varchar(100),
	"purchase_date" date NOT NULL,
	"cost" numeric(18, 0) NOT NULL,
	"useful_life_months" integer NOT NULL,
	"asset_class" "asset_class" NOT NULL,
	"holder_user_id" text,
	"department_id" text,
	"status" "asset_status" NOT NULL,
	"source_request_id" text,
	"source_item_id" text,
	"pending_handover_id" text,
	"note" varchar(1000),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assets_code_unique" UNIQUE("code"),
	CONSTRAINT "assets_cost_non_negative" CHECK ("assets"."cost" >= 0),
	CONSTRAINT "assets_useful_life" CHECK ("assets"."useful_life_months" > 0),
	CONSTRAINT "assets_in_use_has_holder" CHECK ("assets"."status" <> 'IN_USE' or "assets"."holder_user_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "booking_resources" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" "booking_resource_kind" NOT NULL,
	"name" varchar(100) NOT NULL,
	"capacity" integer NOT NULL,
	"plate" varchar(20),
	"location" varchar(200),
	"driver_name" varchar(100),
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_resources_capacity" CHECK ("booking_resources"."capacity" > 0),
	CONSTRAINT "booking_resources_vehicle_plate" CHECK ("booking_resources"."kind" <> 'VEHICLE' or "booking_resources"."plate" is not null)
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" text PRIMARY KEY NOT NULL,
	"resource_id" text NOT NULL,
	"user_id" text NOT NULL,
	"title" varchar(200) NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"attendees" integer NOT NULL,
	"destination" varchar(300),
	"note" varchar(1000),
	"status" "booking_status" NOT NULL,
	"request_id" text,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_id" text,
	"cancel_reason" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_requestId_unique" UNIQUE("request_id"),
	CONSTRAINT "bookings_valid_range" CHECK ("bookings"."ends_at" > "bookings"."starts_at"),
	CONSTRAINT "bookings_attendees" CHECK ("bookings"."attendees" > 0),
	CONSTRAINT "bookings_cancelled" CHECK (("bookings"."status" = 'CANCELLED') = ("bookings"."cancelled_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" text PRIMARY KEY NOT NULL,
	"tax_code" varchar(14) NOT NULL,
	"name" varchar(300) NOT NULL,
	"address" varchar(300),
	"bank_name" varchar(200),
	"bank_account_no_encrypted" text,
	"bank_account_last4" varchar(4),
	"beneficiary_name" varchar(200),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "suppliers_taxCode_unique" UNIQUE("tax_code"),
	CONSTRAINT "suppliers_tax_code" CHECK ("suppliers"."tax_code" ~ '^[0-9]{10}(-[0-9]{3})?$'),
	CONSTRAINT "suppliers_bank_fields" CHECK (("suppliers"."bank_account_no_encrypted" is null and "suppliers"."bank_account_last4" is null)
        or ("suppliers"."bank_account_no_encrypted" is not null and "suppliers"."bank_account_last4" ~ '^[0-9]{4}$' and "suppliers"."bank_name" is not null and "suppliers"."beneficiary_name" is not null))
);
--> statement-breakpoint
CREATE TABLE "holidays" (
	"date" date PRIMARY KEY NOT NULL,
	"name" varchar(150) NOT NULL,
	"confirmed" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leave_balances" (
	"user_id" text NOT NULL,
	"year" integer NOT NULL,
	"entitled_days" integer,
	"carried_days" integer DEFAULT 0 NOT NULL,
	"adjustment" integer DEFAULT 0 NOT NULL,
	"note" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leave_balances_user_id_year_pk" PRIMARY KEY("user_id","year"),
	CONSTRAINT "leave_balances_entitled_range" CHECK ("leave_balances"."entitled_days" is null or "leave_balances"."entitled_days" between 0 and 60),
	CONSTRAINT "leave_balances_carried_range" CHECK ("leave_balances"."carried_days" between 0 and 60),
	CONSTRAINT "leave_balances_adjustment_range" CHECK ("leave_balances"."adjustment" between -60 and 60)
);
--> statement-breakpoint
CREATE TABLE "leave_records" (
	"request_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" varchar(100) NOT NULL,
	"annual" boolean NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"year" integer NOT NULL,
	"days" integer NOT NULL,
	"status" "leave_record_status" DEFAULT 'PENDING' NOT NULL,
	"delegation_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leave_records_days_positive" CHECK ("leave_records"."days" > 0),
	CONSTRAINT "leave_records_range" CHECK ("leave_records"."end_date" >= "leave_records"."start_date")
);
--> statement-breakpoint
CREATE TABLE "reminder_log" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" varchar(40) NOT NULL,
	"item_id" text NOT NULL,
	"day" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "case_file_items" (
	"id" text PRIMARY KEY NOT NULL,
	"case_file_id" text NOT NULL,
	"outgoing_id" text,
	"incoming_id" text,
	"request_id" text,
	"pages" integer,
	"added_by_id" text NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_file_items_one_target" CHECK (num_nonnulls("case_file_items"."outgoing_id", "case_file_items"."incoming_id", "case_file_items"."request_id") = 1),
	CONSTRAINT "case_file_items_pages" CHECK ("case_file_items"."pages" is null or "case_file_items"."pages" > 0)
);
--> statement-breakpoint
CREATE TABLE "case_files" (
	"id" text PRIMARY KEY NOT NULL,
	"code" varchar(30) NOT NULL,
	"title" varchar(500) NOT NULL,
	"year" integer NOT NULL,
	"retention" varchar(30) NOT NULL,
	"owner_department_id" text NOT NULL,
	"keeper_id" text NOT NULL,
	"status" "case_file_status" DEFAULT 'OPEN' NOT NULL,
	"note" varchar(1000),
	"created_by_id" text NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by_id" text,
	"archived_at" timestamp with time zone,
	"archived_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_files_closed" CHECK (("case_files"."status" = 'OPEN') = ("case_files"."closed_at" is null)),
	CONSTRAINT "case_files_archived" CHECK (("case_files"."status" = 'ARCHIVED') = ("case_files"."archived_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "request_finance" ADD COLUMN "acceptance_envelope_id" text;--> statement-breakpoint
ALTER TABLE "request_finance" ADD COLUMN "supplier_id" text;--> statement-breakpoint
ALTER TABLE "request_types" ADD COLUMN "output_document_kind" varchar(40);--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "is_acceptance_record" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "source_request_id" text;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "hired_on" date;--> statement-breakpoint
ALTER TABLE "asset_events" ADD CONSTRAINT "asset_events_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_events" ADD CONSTRAINT "asset_events_from_user_id_user_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_events" ADD CONSTRAINT "asset_events_to_user_id_user_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_events" ADD CONSTRAINT "asset_events_handover_id_asset_handovers_id_fk" FOREIGN KEY ("handover_id") REFERENCES "public"."asset_handovers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_events" ADD CONSTRAINT "asset_events_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_handover_items" ADD CONSTRAINT "asset_handover_items_handover_id_asset_handovers_id_fk" FOREIGN KEY ("handover_id") REFERENCES "public"."asset_handovers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_handover_items" ADD CONSTRAINT "asset_handover_items_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_handovers" ADD CONSTRAINT "asset_handovers_from_user_id_user_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_handovers" ADD CONSTRAINT "asset_handovers_to_user_id_user_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_handovers" ADD CONSTRAINT "asset_handovers_to_department_id_departments_id_fk" FOREIGN KEY ("to_department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_handovers" ADD CONSTRAINT "asset_handovers_envelope_id_signing_envelopes_id_fk" FOREIGN KEY ("envelope_id") REFERENCES "public"."signing_envelopes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_handovers" ADD CONSTRAINT "asset_handovers_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_holder_user_id_user_id_fk" FOREIGN KEY ("holder_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_source_request_id_requests_id_fk" FOREIGN KEY ("source_request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_source_item_id_request_items_id_fk" FOREIGN KEY ("source_item_id") REFERENCES "public"."request_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_pending_handover_id_asset_handovers_id_fk" FOREIGN KEY ("pending_handover_id") REFERENCES "public"."asset_handovers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_resource_id_booking_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."booking_resources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_cancelled_by_id_user_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_records" ADD CONSTRAINT "leave_records_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_records" ADD CONSTRAINT "leave_records_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_records" ADD CONSTRAINT "leave_records_delegation_id_delegations_id_fk" FOREIGN KEY ("delegation_id") REFERENCES "public"."delegations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_file_items" ADD CONSTRAINT "case_file_items_case_file_id_case_files_id_fk" FOREIGN KEY ("case_file_id") REFERENCES "public"."case_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_file_items" ADD CONSTRAINT "case_file_items_outgoing_id_outgoing_documents_id_fk" FOREIGN KEY ("outgoing_id") REFERENCES "public"."outgoing_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_file_items" ADD CONSTRAINT "case_file_items_incoming_id_incoming_documents_id_fk" FOREIGN KEY ("incoming_id") REFERENCES "public"."incoming_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_file_items" ADD CONSTRAINT "case_file_items_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_file_items" ADD CONSTRAINT "case_file_items_added_by_id_user_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_files" ADD CONSTRAINT "case_files_owner_department_id_departments_id_fk" FOREIGN KEY ("owner_department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_files" ADD CONSTRAINT "case_files_keeper_id_user_id_fk" FOREIGN KEY ("keeper_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_files" ADD CONSTRAINT "case_files_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_files" ADD CONSTRAINT "case_files_closed_by_id_user_id_fk" FOREIGN KEY ("closed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_files" ADD CONSTRAINT "case_files_archived_by_id_user_id_fk" FOREIGN KEY ("archived_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "asset_events_asset_id_created_at_index" ON "asset_events" USING btree ("asset_id","created_at");--> statement-breakpoint
CREATE INDEX "asset_handover_items_asset_id_index" ON "asset_handover_items" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "asset_handovers_status_index" ON "asset_handovers" USING btree ("status");--> statement-breakpoint
CREATE INDEX "asset_handovers_envelope_id_index" ON "asset_handovers" USING btree ("envelope_id");--> statement-breakpoint
CREATE INDEX "assets_holder_user_id_index" ON "assets" USING btree ("holder_user_id");--> statement-breakpoint
CREATE INDEX "assets_department_id_index" ON "assets" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "assets_source_item_id_index" ON "assets" USING btree ("source_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_resources_name_index" ON "booking_resources" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_resources_plate_index" ON "booking_resources" USING btree ("plate");--> statement-breakpoint
CREATE INDEX "bookings_resource_id_starts_at_index" ON "bookings" USING btree ("resource_id","starts_at");--> statement-breakpoint
CREATE INDEX "bookings_user_id_starts_at_index" ON "bookings" USING btree ("user_id","starts_at");--> statement-breakpoint
CREATE INDEX "leave_records_user_id_year_index" ON "leave_records" USING btree ("user_id","year");--> statement-breakpoint
CREATE UNIQUE INDEX "reminder_log_kind_item_id_day_index" ON "reminder_log" USING btree ("kind","item_id","day");--> statement-breakpoint
CREATE INDEX "case_file_items_case_file_id_index" ON "case_file_items" USING btree ("case_file_id");--> statement-breakpoint
CREATE UNIQUE INDEX "case_file_items_outgoing_id_index" ON "case_file_items" USING btree ("outgoing_id");--> statement-breakpoint
CREATE UNIQUE INDEX "case_file_items_incoming_id_index" ON "case_file_items" USING btree ("incoming_id");--> statement-breakpoint
CREATE UNIQUE INDEX "case_file_items_request_id_index" ON "case_file_items" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "case_files_year_code_index" ON "case_files" USING btree ("year","code");--> statement-breakpoint
CREATE INDEX "case_files_owner_department_id_year_index" ON "case_files" USING btree ("owner_department_id","year");--> statement-breakpoint
ALTER TABLE "request_finance" ADD CONSTRAINT "request_finance_acceptance_envelope_id_signing_envelopes_id_fk" FOREIGN KEY ("acceptance_envelope_id") REFERENCES "public"."signing_envelopes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_finance" ADD CONSTRAINT "request_finance_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_source_request_id_requests_id_fk" FOREIGN KEY ("source_request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "requests_source_request_id_index" ON "requests" USING btree ("source_request_id");--> statement-breakpoint
ALTER TABLE "request_types" ADD CONSTRAINT "request_types_output_document_kind" CHECK ("request_types"."output_document_kind" is null or "request_types"."output_document_kind" in ('CONG_VAN', 'TO_TRINH', 'QUYET_DINH', 'THONG_BAO', 'GIAY_NGHI_PHEP', 'GIAY_DE_NGHI_THANH_TOAN'));--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_source_not_self" CHECK ("requests"."source_request_id" is null or "requests"."source_request_id" <> "requests"."id");--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS unaccent;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_overlap" EXCLUDE USING gist ("resource_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&) WHERE ("status" <> 'CANCELLED');--> statement-breakpoint
UPDATE "request_types" SET "output_document_kind" = CASE "code" WHEN 'LEAVE' THEN 'GIAY_NGHI_PHEP' WHEN 'ASSET_BUY' THEN 'QUYET_DINH' WHEN 'RECRUIT' THEN 'QUYET_DINH' WHEN 'CONG_TAC' THEN 'QUYET_DINH' ELSE 'GIAY_DE_NGHI_THANH_TOAN' END WHERE "output_document_kind" IS NULL AND "code" IN ('LEAVE', 'ASSET_BUY', 'RECRUIT', 'CONG_TAC', 'EXPENSE', 'PAYMENT', 'ADVANCE', 'SETTLEMENT');--> statement-breakpoint
UPDATE "request_types" SET "form_schema" = (SELECT coalesce(jsonb_agg(f), '[]'::jsonb) FROM jsonb_array_elements("form_schema") f WHERE f->>'key' <> 'bankAccount') WHERE "code" = 'PAYMENT';
