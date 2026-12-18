CREATE TYPE "public"."asset_count_result" AS ENUM('FOUND', 'DAMAGED', 'MISSING');--> statement-breakpoint
CREATE TYPE "public"."asset_depreciation_run_status" AS ENUM('DRAFT', 'POSTED');--> statement-breakpoint
CREATE TYPE "public"."asset_disposal_status" AS ENUM('SIGNING', 'SIGNED', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."asset_inventory_status" AS ENUM('COUNTING', 'SIGNING', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."archive_transfer_status" AS ENUM('SIGNING', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."record_destruction_status" AS ENUM('APPRAISING', 'APPRAISED', 'DECIDED', 'DESTROYED', 'CANCELLED');--> statement-breakpoint
ALTER TYPE "public"."asset_event_action" ADD VALUE 'COUNTED';--> statement-breakpoint
ALTER TYPE "public"."asset_event_action" ADD VALUE 'DISPOSED';--> statement-breakpoint
ALTER TYPE "public"."case_file_status" ADD VALUE 'DESTROYED';--> statement-breakpoint
CREATE SEQUENCE "public"."asset_disposal_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."asset_inventory_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."archive_transfer_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "public"."record_destruction_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "asset_depreciation_lines" (
	"run_id" text NOT NULL,
	"asset_id" text NOT NULL,
	"amount" numeric(18, 0) NOT NULL,
	"accumulated" numeric(18, 0) NOT NULL,
	"remaining" numeric(18, 0) NOT NULL,
	CONSTRAINT "asset_depreciation_lines_run_id_asset_id_pk" PRIMARY KEY("run_id","asset_id"),
	CONSTRAINT "asset_depreciation_lines_amounts" CHECK ("asset_depreciation_lines"."amount" >= 0 and "asset_depreciation_lines"."accumulated" >= 0 and "asset_depreciation_lines"."remaining" >= 0)
);
--> statement-breakpoint
CREATE TABLE "asset_depreciation_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"period" varchar(7) NOT NULL,
	"status" "asset_depreciation_run_status" DEFAULT 'DRAFT' NOT NULL,
	"total_amount" numeric(18, 0) NOT NULL,
	"asset_count" integer NOT NULL,
	"created_by_id" text NOT NULL,
	"posted_at" timestamp with time zone,
	"posted_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_depreciation_runs_period_unique" UNIQUE("period"),
	CONSTRAINT "asset_depreciation_runs_period" CHECK ("asset_depreciation_runs"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "asset_depreciation_runs_posted" CHECK (("asset_depreciation_runs"."status" = 'POSTED') = ("asset_depreciation_runs"."posted_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "asset_disposals" (
	"id" text PRIMARY KEY NOT NULL,
	"code" varchar(30) NOT NULL,
	"asset_id" text NOT NULL,
	"reason" varchar(1000) NOT NULL,
	"method" varchar(100) NOT NULL,
	"council_ids" text[] NOT NULL,
	"status" "asset_disposal_status" DEFAULT 'SIGNING' NOT NULL,
	"envelope_id" text,
	"proposed_residual" numeric(18, 0) NOT NULL,
	"decision_number" varchar(50),
	"decision_date" date,
	"decided_by_id" text,
	"residual_value" numeric(18, 0),
	"proceeds" numeric(18, 0),
	"disposal_cost" numeric(18, 0),
	"created_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_disposals_code_unique" UNIQUE("code"),
	CONSTRAINT "asset_disposals_council" CHECK (cardinality("asset_disposals"."council_ids") between 2 and 15),
	CONSTRAINT "asset_disposals_completed" CHECK (("asset_disposals"."status" = 'COMPLETED') = ("asset_disposals"."decision_date" is not null and "asset_disposals"."residual_value" is not null and "asset_disposals"."proceeds" is not null and "asset_disposals"."disposal_cost" is not null)),
	CONSTRAINT "asset_disposals_amounts" CHECK ("asset_disposals"."proceeds" >= 0 and "asset_disposals"."disposal_cost" >= 0 and "asset_disposals"."residual_value" >= 0)
);
--> statement-breakpoint
CREATE TABLE "asset_inventories" (
	"id" text PRIMARY KEY NOT NULL,
	"code" varchar(30) NOT NULL,
	"title" varchar(200) NOT NULL,
	"count_date" date NOT NULL,
	"department_id" text,
	"council_ids" text[] NOT NULL,
	"status" "asset_inventory_status" DEFAULT 'COUNTING' NOT NULL,
	"envelope_id" text,
	"created_by_id" text NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_inventories_code_unique" UNIQUE("code"),
	CONSTRAINT "asset_inventories_council" CHECK (cardinality("asset_inventories"."council_ids") between 2 and 15),
	CONSTRAINT "asset_inventories_completed" CHECK (("asset_inventories"."status" = 'COMPLETED') = ("asset_inventories"."completed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "asset_inventory_lines" (
	"inventory_id" text NOT NULL,
	"asset_id" text NOT NULL,
	"book_status" "asset_status" NOT NULL,
	"book_holder_id" text,
	"book_value" numeric(18, 0) NOT NULL,
	"result" "asset_count_result",
	"condition" varchar(200),
	"note" varchar(500),
	CONSTRAINT "asset_inventory_lines_inventory_id_asset_id_pk" PRIMARY KEY("inventory_id","asset_id")
);
--> statement-breakpoint
CREATE TABLE "vehicle_trips" (
	"id" text PRIMARY KEY NOT NULL,
	"booking_id" text NOT NULL,
	"code" varchar(30) NOT NULL,
	"driver_name" varchar(100) NOT NULL,
	"driver_phone" varchar(20),
	"dispatch_note" varchar(500),
	"dispatched_by_id" text NOT NULL,
	"dispatched_at" timestamp with time zone NOT NULL,
	"odometer_start" integer,
	"odometer_end" integer,
	"actual_start" timestamp with time zone,
	"actual_end" timestamp with time zone,
	"fuel_cost" numeric(18, 0),
	"toll_cost" numeric(18, 0),
	"trip_note" varchar(1000),
	"logged_by_id" text,
	"logged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_trips_bookingId_unique" UNIQUE("booking_id"),
	CONSTRAINT "vehicle_trips_code_unique" UNIQUE("code"),
	CONSTRAINT "vehicle_trips_odometer" CHECK ("vehicle_trips"."odometer_end" >= "vehicle_trips"."odometer_start" and "vehicle_trips"."odometer_start" >= 0),
	CONSTRAINT "vehicle_trips_actual_range" CHECK ("vehicle_trips"."actual_end" > "vehicle_trips"."actual_start"),
	CONSTRAINT "vehicle_trips_costs" CHECK ("vehicle_trips"."fuel_cost" >= 0 and "vehicle_trips"."toll_cost" >= 0),
	CONSTRAINT "vehicle_trips_logged" CHECK (num_nulls("vehicle_trips"."logged_at", "vehicle_trips"."odometer_start", "vehicle_trips"."odometer_end", "vehicle_trips"."actual_start", "vehicle_trips"."actual_end", "vehicle_trips"."fuel_cost", "vehicle_trips"."toll_cost") in (0, 7))
);
--> statement-breakpoint
CREATE TABLE "archive_transfers" (
	"id" text PRIMARY KEY NOT NULL,
	"code" varchar(30) NOT NULL,
	"department_id" text NOT NULL,
	"giver_id" text NOT NULL,
	"receiver_id" text NOT NULL,
	"status" "archive_transfer_status" DEFAULT 'SIGNING' NOT NULL,
	"envelope_id" text,
	"created_by_id" text NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "archive_transfers_code_unique" UNIQUE("code"),
	CONSTRAINT "archive_transfers_parties" CHECK ("archive_transfers"."giver_id" <> "archive_transfers"."receiver_id"),
	CONSTRAINT "archive_transfers_completed" CHECK (("archive_transfers"."status" = 'COMPLETED') = ("archive_transfers"."completed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "record_destructions" (
	"id" text PRIMARY KEY NOT NULL,
	"code" varchar(30) NOT NULL,
	"reason" varchar(1000) NOT NULL,
	"council_ids" text[] NOT NULL,
	"status" "record_destruction_status" DEFAULT 'APPRAISING' NOT NULL,
	"envelope_id" text,
	"decision_number" varchar(50),
	"decision_date" date,
	"decided_by_id" text,
	"destroyed_on" date,
	"method" varchar(200),
	"destroyed_by_id" text,
	"created_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "record_destructions_code_unique" UNIQUE("code"),
	CONSTRAINT "record_destructions_council" CHECK (cardinality("record_destructions"."council_ids") between 3 and 15),
	CONSTRAINT "record_destructions_decided" CHECK (("record_destructions"."status" in ('DECIDED', 'DESTROYED')) = ("record_destructions"."decision_number" is not null and "record_destructions"."decision_date" is not null)),
	CONSTRAINT "record_destructions_destroyed" CHECK (("record_destructions"."status" = 'DESTROYED') = ("record_destructions"."destroyed_on" is not null and "record_destructions"."method" is not null))
);
--> statement-breakpoint
ALTER TABLE "case_files" DROP CONSTRAINT "case_files_archived";--> statement-breakpoint
ALTER TABLE "leave_records" ALTER COLUMN "days" SET DATA TYPE numeric(4, 1);--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "disposed_at" date;--> statement-breakpoint
UPDATE "assets" SET "disposed_at" = ("updated_at" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date WHERE "status" = 'DISPOSED' AND "disposed_at" IS NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "series_id" text;--> statement-breakpoint
ALTER TABLE "finance_type_settings" ADD COLUMN "debit_account" varchar(10);--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "chief_sign_method" varchar(8);--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "director_sign_method" varchar(8);--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD COLUMN "postings" jsonb;--> statement-breakpoint
ALTER TABLE "request_finance" ADD COLUMN "acceptance_confirmed_attachment_id" text;--> statement-breakpoint
ALTER TABLE "request_finance" ADD COLUMN "acceptance_confirmed_by_id" text;--> statement-breakpoint
ALTER TABLE "request_finance" ADD COLUMN "acceptance_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leave_records" ADD COLUMN "starts_afternoon" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_records" ADD COLUMN "ends_morning" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_records" ADD COLUMN "cancel_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leave_records" ADD COLUMN "cancel_reason" varchar(500);--> statement-breakpoint
ALTER TABLE "case_files" ADD COLUMN "archive_transfer_id" text;--> statement-breakpoint
ALTER TABLE "case_files" ADD COLUMN "destruction_id" text;--> statement-breakpoint
ALTER TABLE "asset_depreciation_lines" ADD CONSTRAINT "asset_depreciation_lines_run_id_asset_depreciation_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."asset_depreciation_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_depreciation_lines" ADD CONSTRAINT "asset_depreciation_lines_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_depreciation_runs" ADD CONSTRAINT "asset_depreciation_runs_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_depreciation_runs" ADD CONSTRAINT "asset_depreciation_runs_posted_by_id_user_id_fk" FOREIGN KEY ("posted_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_disposals" ADD CONSTRAINT "asset_disposals_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_disposals" ADD CONSTRAINT "asset_disposals_envelope_id_signing_envelopes_id_fk" FOREIGN KEY ("envelope_id") REFERENCES "public"."signing_envelopes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_disposals" ADD CONSTRAINT "asset_disposals_decided_by_id_user_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_disposals" ADD CONSTRAINT "asset_disposals_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_inventories" ADD CONSTRAINT "asset_inventories_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_inventories" ADD CONSTRAINT "asset_inventories_envelope_id_signing_envelopes_id_fk" FOREIGN KEY ("envelope_id") REFERENCES "public"."signing_envelopes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_inventories" ADD CONSTRAINT "asset_inventories_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_inventory_lines" ADD CONSTRAINT "asset_inventory_lines_inventory_id_asset_inventories_id_fk" FOREIGN KEY ("inventory_id") REFERENCES "public"."asset_inventories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_inventory_lines" ADD CONSTRAINT "asset_inventory_lines_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_inventory_lines" ADD CONSTRAINT "asset_inventory_lines_book_holder_id_user_id_fk" FOREIGN KEY ("book_holder_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_trips" ADD CONSTRAINT "vehicle_trips_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_trips" ADD CONSTRAINT "vehicle_trips_dispatched_by_id_user_id_fk" FOREIGN KEY ("dispatched_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_trips" ADD CONSTRAINT "vehicle_trips_logged_by_id_user_id_fk" FOREIGN KEY ("logged_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "archive_transfers" ADD CONSTRAINT "archive_transfers_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "archive_transfers" ADD CONSTRAINT "archive_transfers_giver_id_user_id_fk" FOREIGN KEY ("giver_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "archive_transfers" ADD CONSTRAINT "archive_transfers_receiver_id_user_id_fk" FOREIGN KEY ("receiver_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "archive_transfers" ADD CONSTRAINT "archive_transfers_envelope_id_signing_envelopes_id_fk" FOREIGN KEY ("envelope_id") REFERENCES "public"."signing_envelopes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "archive_transfers" ADD CONSTRAINT "archive_transfers_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_destructions" ADD CONSTRAINT "record_destructions_envelope_id_signing_envelopes_id_fk" FOREIGN KEY ("envelope_id") REFERENCES "public"."signing_envelopes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_destructions" ADD CONSTRAINT "record_destructions_decided_by_id_user_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_destructions" ADD CONSTRAINT "record_destructions_destroyed_by_id_user_id_fk" FOREIGN KEY ("destroyed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_destructions" ADD CONSTRAINT "record_destructions_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "asset_depreciation_lines_asset_id_index" ON "asset_depreciation_lines" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "asset_disposals_envelope_id_index" ON "asset_disposals" USING btree ("envelope_id");--> statement-breakpoint
CREATE UNIQUE INDEX "asset_disposals_open_asset" ON "asset_disposals" USING btree ("asset_id") WHERE "asset_disposals"."status" in ('SIGNING', 'SIGNED');--> statement-breakpoint
CREATE INDEX "asset_inventories_status_index" ON "asset_inventories" USING btree ("status");--> statement-breakpoint
CREATE INDEX "asset_inventories_envelope_id_index" ON "asset_inventories" USING btree ("envelope_id");--> statement-breakpoint
CREATE INDEX "asset_inventory_lines_asset_id_index" ON "asset_inventory_lines" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "vehicle_trips_actual_start_index" ON "vehicle_trips" USING btree ("actual_start");--> statement-breakpoint
CREATE INDEX "archive_transfers_envelope_id_index" ON "archive_transfers" USING btree ("envelope_id");--> statement-breakpoint
CREATE INDEX "record_destructions_envelope_id_index" ON "record_destructions" USING btree ("envelope_id");--> statement-breakpoint
ALTER TABLE "request_finance" ADD CONSTRAINT "request_finance_acceptance_confirmed_attachment_id_attachments_id_fk" FOREIGN KEY ("acceptance_confirmed_attachment_id") REFERENCES "public"."attachments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_finance" ADD CONSTRAINT "request_finance_acceptance_confirmed_by_id_user_id_fk" FOREIGN KEY ("acceptance_confirmed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_files" ADD CONSTRAINT "case_files_archive_transfer_id_archive_transfers_id_fk" FOREIGN KEY ("archive_transfer_id") REFERENCES "public"."archive_transfers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_files" ADD CONSTRAINT "case_files_destruction_id_record_destructions_id_fk" FOREIGN KEY ("destruction_id") REFERENCES "public"."record_destructions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_series_id_starts_at_index" ON "bookings" USING btree ("series_id","starts_at");--> statement-breakpoint
CREATE INDEX "case_files_archive_transfer_id_index" ON "case_files" USING btree ("archive_transfer_id");--> statement-breakpoint
CREATE INDEX "case_files_destruction_id_index" ON "case_files" USING btree ("destruction_id");--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_disposed_at" CHECK (("assets"."status" = 'DISPOSED') = ("assets"."disposed_at" is not null));--> statement-breakpoint
ALTER TABLE "finance_type_settings" ADD CONSTRAINT "finance_type_settings_debit_account" CHECK ("finance_type_settings"."debit_account" is null or "finance_type_settings"."debit_account" ~ '^[1-9][0-9]{2,5}$');--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_sign_methods" CHECK (("payment_vouchers"."chief_sign_method" is null or ("payment_vouchers"."chief_sign_method" in ('PIN', 'PASSWORD') and "payment_vouchers"."chief_signed_by_id" is not null))
        and ("payment_vouchers"."director_sign_method" is null or ("payment_vouchers"."director_sign_method" in ('PIN', 'PASSWORD') and "payment_vouchers"."director_signed_by_id" is not null)));--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_postings_array" CHECK ("payment_vouchers"."postings" is null or jsonb_typeof("payment_vouchers"."postings") = 'array');--> statement-breakpoint
ALTER TABLE "request_finance" ADD CONSTRAINT "request_finance_acceptance_confirmed" CHECK (num_nonnulls("request_finance"."acceptance_confirmed_attachment_id", "request_finance"."acceptance_confirmed_by_id", "request_finance"."acceptance_confirmed_at") in (0, 3));--> statement-breakpoint
ALTER TABLE "leave_records" ADD CONSTRAINT "leave_records_days_half_step" CHECK ("leave_records"."days" * 2 = trunc("leave_records"."days" * 2));--> statement-breakpoint
ALTER TABLE "leave_records" ADD CONSTRAINT "leave_records_cancel_reason" CHECK (("leave_records"."cancel_requested_at" is null) = ("leave_records"."cancel_reason" is null));--> statement-breakpoint
ALTER TABLE "case_files" ADD CONSTRAINT "case_files_permanent_kept" CHECK (not ("case_files"."status"::text = 'DESTROYED' and "case_files"."retention" = 'Vĩnh viễn'));--> statement-breakpoint
ALTER TABLE "case_files" ADD CONSTRAINT "case_files_archived" CHECK (("case_files"."status"::text in ('ARCHIVED', 'DESTROYED')) = ("case_files"."archived_at" is not null));