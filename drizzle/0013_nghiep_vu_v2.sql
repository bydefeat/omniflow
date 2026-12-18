CREATE TYPE "public"."step_status" AS ENUM('PENDING', 'ACTIVE', 'APPROVED', 'REJECTED', 'RETURNED', 'SKIPPED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."assignment_role" AS ENUM('LEAD', 'COORDINATE', 'INFORM');--> statement-breakpoint
CREATE TYPE "public"."document_kind" AS ENUM('CONG_VAN', 'TO_TRINH', 'QUYET_DINH', 'THONG_BAO', 'GIAY_NGHI_PHEP', 'GIAY_DE_NGHI_THANH_TOAN');--> statement-breakpoint
CREATE TYPE "public"."document_urgency" AS ENUM('NORMAL', 'KHAN', 'THUONG_KHAN', 'HOA_TOC');--> statement-breakpoint
CREATE TYPE "public"."incoming_status" AS ENUM('RECEIVED', 'DIRECTING', 'PROCESSING', 'DONE', 'RECALLED');--> statement-breakpoint
CREATE TYPE "public"."outgoing_status" AS ENUM('DRAFT', 'REVIEWING', 'FORMAT_CHECK', 'SIGNING', 'SIGNED', 'ISSUED', 'RECALLED');--> statement-breakpoint
CREATE TYPE "public"."register_direction" AS ENUM('OUT', 'IN');--> statement-breakpoint
CREATE TYPE "public"."advance_status" AS ENUM('OPEN', 'SETTLED');--> statement-breakpoint
CREATE TYPE "public"."budget_entry_type" AS ENUM('PLAN', 'RESERVE', 'RELEASE', 'CONSUME', 'REFUND', 'REVERSAL');--> statement-breakpoint
CREATE TYPE "public"."finance_kind" AS ENUM('PAYMENT', 'PURCHASE', 'ADVANCE', 'SETTLEMENT');--> statement-breakpoint
CREATE TYPE "public"."invoice_payment_method" AS ENUM('CASH', 'NON_CASH');--> statement-breakpoint
CREATE TYPE "public"."invoice_relation" AS ENUM('ORIGINAL', 'REPLACEMENT', 'ADJUSTMENT');--> statement-breakpoint
CREATE TYPE "public"."invoice_verification" AS ENUM('VALID', 'INVALID');--> statement-breakpoint
CREATE TYPE "public"."over_budget_policy" AS ENUM('BLOCK', 'REQUIRE_CEO');--> statement-breakpoint
CREATE TYPE "public"."settlement_outcome" AS ENUM('PAY_EXTRA', 'REFUND', 'EVEN');--> statement-breakpoint
CREATE TYPE "public"."authorization_scope" AS ENUM('DIRECTOR', 'CHIEF_ACCOUNTANT');--> statement-breakpoint
CREATE TYPE "public"."voucher_kind" AS ENUM('PAYMENT', 'REVERSAL');--> statement-breakpoint
CREATE TYPE "public"."voucher_method" AS ENUM('CASH', 'TRANSFER');--> statement-breakpoint
CREATE TYPE "public"."voucher_payee_type" AS ENUM('EMPLOYEE', 'SUPPLIER', 'INDIVIDUAL');--> statement-breakpoint
CREATE TYPE "public"."voucher_status" AS ENUM('DRAFT', 'APPROVED', 'CONFIRMED', 'VOIDED');--> statement-breakpoint
CREATE TYPE "public"."assignee_kind" AS ENUM('MANAGER', 'DEPARTMENT_HEAD', 'ROLE', 'USER');--> statement-breakpoint
CREATE TYPE "public"."request_urgency" AS ENUM('NORMAL', 'URGENT', 'VERY_URGENT', 'FLASH');--> statement-breakpoint
CREATE TYPE "public"."resume_from" AS ENUM('RETURNING_STEP', 'FIRST_STEP');--> statement-breakpoint
CREATE TYPE "public"."return_target" AS ENUM('REQUESTER', 'PREVIOUS_STEP');--> statement-breakpoint
CREATE TYPE "public"."step_mode" AS ENUM('ONE', 'ANY', 'ALL', 'QUORUM');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('UNPAID', 'PARTIALLY_PAID', 'PAID', 'NOT_REQUIRED');--> statement-breakpoint
CREATE TYPE "public"."signing_authorization_scope" AS ENUM('ORGANIZATION_SEAL', 'SIGN_ON_BEHALF');--> statement-breakpoint
CREATE TYPE "public"."signing_authorization_status" AS ENUM('ACTIVE', 'REVOKED');--> statement-breakpoint
CREATE TYPE "public"."certificate_kind" AS ENUM('PERSON', 'ORGANIZATION');--> statement-breakpoint
CREATE TYPE "public"."certificate_provider" AS ENUM('INTERNAL_CA');--> statement-breakpoint
CREATE TYPE "public"."certificate_status" AS ENUM('ACTIVE', 'REVOKED');--> statement-breakpoint
CREATE TYPE "public"."sign_mode" AS ENUM('DIRECT', 'KT', 'TL', 'TUQ');--> statement-breakpoint
CREATE TYPE "public"."signing_envelope_event_action" AS ENUM('CREATED', 'SIGNED', 'REFUSED', 'RESUBMITTED', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."signing_envelope_signer_status" AS ENUM('WAITING', 'PENDING', 'SIGNED', 'REFUSED');--> statement-breakpoint
CREATE TYPE "public"."signing_envelope_status" AS ENUM('IN_PROGRESS', 'REFUSED', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
ALTER TYPE "public"."approval_result" ADD VALUE 'ESCALATED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'SIGNING_NEEDED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'SIGNING_REFUSED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'SIGNING_COMPLETED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'APPROVAL_ESCALATED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'REQUEST_PROGRESS';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'CONSULT_REQUESTED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'CONSULT_ANSWERED';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'REQUEST_COMMENTED';--> statement-breakpoint
CREATE TABLE "approval_limits" (
	"id" text PRIMARY KEY NOT NULL,
	"role" varchar(30),
	"user_id" text,
	"max_amount" numeric(18, 0),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "approval_limits_role_unique" UNIQUE("role"),
	CONSTRAINT "approval_limits_userId_unique" UNIQUE("user_id"),
	CONSTRAINT "approval_limits_single_subject" CHECK (num_nonnulls("approval_limits"."role", "approval_limits"."user_id") = 1),
	CONSTRAINT "approval_limits_non_negative" CHECK ("approval_limits"."max_amount" is null or "approval_limits"."max_amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "request_consultations" (
	"id" text PRIMARY KEY NOT NULL,
	"request_id" text NOT NULL,
	"round" integer NOT NULL,
	"asked_by_id" text NOT NULL,
	"asked_to_id" text NOT NULL,
	"question" varchar(1000) NOT NULL,
	"answer" varchar(2000),
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_consultations_answer_fields" CHECK (("request_consultations"."answer" is null) = ("request_consultations"."answered_at" is null))
);
--> statement-breakpoint
CREATE TABLE "step_instances" (
	"id" text PRIMARY KEY NOT NULL,
	"request_id" text NOT NULL,
	"round" integer NOT NULL,
	"step_order" integer NOT NULL,
	"name" varchar(100) NOT NULL,
	"status" "step_status" DEFAULT 'PENDING' NOT NULL,
	"reason" varchar(500),
	"config" jsonb NOT NULL,
	"carried_from_id" text,
	"activated_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_consultations" (
	"id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"asked_by_id" text NOT NULL,
	"consultee_id" text NOT NULL,
	"question" varchar(1000) NOT NULL,
	"answer" varchar(2000),
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_consultations_answer" CHECK (("document_consultations"."answer" is null) = ("document_consultations"."answered_at" is null))
);
--> statement-breakpoint
CREATE TABLE "document_distributions" (
	"id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"department_id" text,
	"user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_distributions_one_target" CHECK (num_nonnulls("document_distributions"."department_id", "document_distributions"."user_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "document_events" (
	"id" text PRIMARY KEY NOT NULL,
	"outgoing_id" text,
	"incoming_id" text,
	"actor_id" text NOT NULL,
	"action" varchar(40) NOT NULL,
	"comment" varchar(2000),
	"version" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_events_one_target" CHECK (num_nonnulls("document_events"."outgoing_id", "document_events"."incoming_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "document_registers" (
	"id" text PRIMARY KEY NOT NULL,
	"year" integer NOT NULL,
	"direction" "register_direction" NOT NULL,
	"code" varchar(30) NOT NULL,
	"name" varchar(150) NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_registers_last_number_non_negative" CHECK ("document_registers"."last_number" >= 0)
);
--> statement-breakpoint
CREATE TABLE "document_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"version" integer NOT NULL,
	"label" varchar(200) NOT NULL,
	"storage_key" varchar(100) NOT NULL,
	"sha256" varchar(64) NOT NULL,
	"size_bytes" integer NOT NULL,
	"signed" boolean DEFAULT false NOT NULL,
	"certificate_id" varchar(100),
	"slots" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"snapshot" jsonb,
	"source_file_name" varchar(255),
	"source_storage_key" varchar(100),
	"source_mime_type" varchar(100),
	"source_sha256" varchar(64),
	"created_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_versions_source_file" CHECK (("document_versions"."source_storage_key" is null) = ("document_versions"."source_sha256" is null) and ("document_versions"."source_storage_key" is null) = ("document_versions"."source_file_name" is null))
);
--> statement-breakpoint
CREATE TABLE "incoming_assignments" (
	"id" text PRIMARY KEY NOT NULL,
	"incoming_id" text NOT NULL,
	"role" "assignment_role" NOT NULL,
	"department_id" text,
	"user_id" text,
	"assigned_by_id" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "incoming_assignments_one_target" CHECK (num_nonnulls("incoming_assignments"."department_id", "incoming_assignments"."user_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "incoming_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"register_id" text NOT NULL,
	"arrival_number" integer NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "incoming_status" DEFAULT 'RECEIVED' NOT NULL,
	"sender_name" varchar(200) NOT NULL,
	"original_symbol" varchar(60) NOT NULL,
	"original_date" date NOT NULL,
	"kind_name" varchar(100) NOT NULL,
	"subject" varchar(500) NOT NULL,
	"urgency" "document_urgency" DEFAULT 'NORMAL' NOT NULL,
	"file_name" varchar(255),
	"storage_key" varchar(100),
	"mime_type" varchar(100),
	"size_bytes" integer,
	"sha256" varchar(64),
	"source_outgoing_id" text,
	"received_by_id" text NOT NULL,
	"leader_id" text,
	"directive" varchar(2000),
	"directed_at" timestamp with time zone,
	"deadline" date,
	"completed_at" timestamp with time zone,
	"completed_by_id" text,
	"result" varchar(2000),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "incoming_documents_file" CHECK (("incoming_documents"."storage_key" is null) = ("incoming_documents"."file_name" is null)),
	CONSTRAINT "incoming_documents_done" CHECK (("incoming_documents"."status" = 'DONE') = ("incoming_documents"."completed_at" is not null)),
	CONSTRAINT "incoming_documents_directing_leader" CHECK ("incoming_documents"."status" <> 'DIRECTING' or "incoming_documents"."leader_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "organization_settings" (
	"id" varchar(20) PRIMARY KEY DEFAULT 'default' NOT NULL,
	"parent_name" varchar(200),
	"name" varchar(200) NOT NULL,
	"abbreviation" varchar(20) NOT NULL,
	"place" varchar(100) NOT NULL,
	"address" varchar(300),
	"phone" varchar(50),
	"email" varchar(100),
	"website" varchar(100),
	"legal_representative_id" text,
	"legal_representative_title" varchar(150),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_settings_singleton" CHECK ("organization_settings"."id" = 'default')
);
--> statement-breakpoint
CREATE TABLE "outgoing_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"verify_code" varchar(30) NOT NULL,
	"kind" "document_kind" NOT NULL,
	"status" "outgoing_status" DEFAULT 'DRAFT' NOT NULL,
	"subject" varchar(500) NOT NULL,
	"urgency" "document_urgency" DEFAULT 'NORMAL' NOT NULL,
	"recipients" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"content" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"uploaded" boolean DEFAULT false NOT NULL,
	"receivers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"copies" integer DEFAULT 1 NOT NULL,
	"department_id" text NOT NULL,
	"drafter_id" text NOT NULL,
	"reviewer_id" text,
	"signer_id" text NOT NULL,
	"sign_mode" "sign_mode" DEFAULT 'DIRECT' NOT NULL,
	"authority_title" varchar(150),
	"signer_title" varchar(150) NOT NULL,
	"request_id" text,
	"replies_to_id" text,
	"corrects_id" text,
	"content_initialed_by_id" text,
	"content_initialed_at" timestamp with time zone,
	"format_initialed_by_id" text,
	"format_initialed_at" timestamp with time zone,
	"signed_at" timestamp with time zone,
	"register_id" text,
	"number" integer,
	"symbol" varchar(60),
	"issued_at" timestamp with time zone,
	"issued_by_id" text,
	"recalled_at" timestamp with time zone,
	"recalled_by_id" text,
	"recall_reason" varchar(500),
	"current_version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outgoing_documents_verifyCode_unique" UNIQUE("verify_code"),
	CONSTRAINT "outgoing_documents_requestId_unique" UNIQUE("request_id"),
	CONSTRAINT "outgoing_documents_number_when_issued" CHECK (("outgoing_documents"."status"::text in ('ISSUED', 'RECALLED')) = ("outgoing_documents"."number" is not null and "outgoing_documents"."symbol" is not null and "outgoing_documents"."register_id" is not null and "outgoing_documents"."issued_at" is not null)),
	CONSTRAINT "outgoing_documents_recall_reason" CHECK (("outgoing_documents"."status" = 'RECALLED') = ("outgoing_documents"."recall_reason" is not null)),
	CONSTRAINT "outgoing_documents_copies_positive" CHECK ("outgoing_documents"."copies" > 0),
	CONSTRAINT "outgoing_documents_authority_for_mode" CHECK ("outgoing_documents"."sign_mode" = 'DIRECT' or "outgoing_documents"."authority_title" is not null)
);
--> statement-breakpoint
CREATE TABLE "advances" (
	"request_id" text PRIMARY KEY NOT NULL,
	"requester_id" text NOT NULL,
	"amount" numeric(18, 0) NOT NULL,
	"due_date" date NOT NULL,
	"status" "advance_status" DEFAULT 'OPEN' NOT NULL,
	"settlement_request_id" text,
	"settled_at" timestamp with time zone,
	"settled_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "advances_settlementRequestId_unique" UNIQUE("settlement_request_id"),
	CONSTRAINT "advances_amount_positive" CHECK ("advances"."amount" > 0),
	CONSTRAINT "advances_settled_fields" CHECK (("advances"."status" = 'SETTLED') = ("advances"."settled_at" is not null and "advances"."settled_by_id" is not null and "advances"."settlement_request_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "budget_ledger" (
	"id" text PRIMARY KEY NOT NULL,
	"budget_id" text NOT NULL,
	"request_id" text,
	"voucher_id" text,
	"entry_type" "budget_entry_type" NOT NULL,
	"plan_delta" numeric(18, 0) DEFAULT '0' NOT NULL,
	"reserved_delta" numeric(18, 0) DEFAULT '0' NOT NULL,
	"consumed_delta" numeric(18, 0) DEFAULT '0' NOT NULL,
	"reverses_id" text,
	"note" varchar(500) NOT NULL,
	"actor_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_ledger_reversesId_unique" UNIQUE("reverses_id"),
	CONSTRAINT "budget_ledger_shape" CHECK (case "budget_ledger"."entry_type"
        when 'PLAN' then "budget_ledger"."plan_delta" <> 0 and "budget_ledger"."reserved_delta" = 0 and "budget_ledger"."consumed_delta" = 0 and "budget_ledger"."request_id" is null
        when 'RESERVE' then "budget_ledger"."reserved_delta" > 0 and "budget_ledger"."plan_delta" = 0 and "budget_ledger"."consumed_delta" = 0 and "budget_ledger"."request_id" is not null
        when 'RELEASE' then "budget_ledger"."reserved_delta" < 0 and "budget_ledger"."plan_delta" = 0 and "budget_ledger"."consumed_delta" = 0 and "budget_ledger"."request_id" is not null
        when 'CONSUME' then "budget_ledger"."consumed_delta" > 0 and "budget_ledger"."reserved_delta" = -"budget_ledger"."consumed_delta" and "budget_ledger"."plan_delta" = 0 and "budget_ledger"."voucher_id" is not null
        when 'REFUND' then "budget_ledger"."consumed_delta" < 0 and "budget_ledger"."reserved_delta" = 0 and "budget_ledger"."plan_delta" = 0 and "budget_ledger"."request_id" is not null
        when 'REVERSAL' then "budget_ledger"."reverses_id" is not null and "budget_ledger"."consumed_delta" <= 0 and "budget_ledger"."reserved_delta" = -"budget_ledger"."consumed_delta" and "budget_ledger"."plan_delta" = 0 and "budget_ledger"."voucher_id" is not null
      end),
	CONSTRAINT "budget_ledger_reverses_only_reversal" CHECK (("budget_ledger"."entry_type" = 'REVERSAL') = ("budget_ledger"."reverses_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "budgets" (
	"id" text PRIMARY KEY NOT NULL,
	"department_id" text NOT NULL,
	"year" integer NOT NULL,
	"category_id" text NOT NULL,
	"plan_amount" numeric(18, 0) DEFAULT '0' NOT NULL,
	"reserved_amount" numeric(18, 0) DEFAULT '0' NOT NULL,
	"consumed_amount" numeric(18, 0) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budgets_year" CHECK ("budgets"."year" between 2000 and 2100),
	CONSTRAINT "budgets_non_negative" CHECK ("budgets"."plan_amount" >= 0 and "budgets"."reserved_amount" >= 0 and "budgets"."consumed_amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "expense_categories" (
	"id" text PRIMARY KEY NOT NULL,
	"code" varchar(20) NOT NULL,
	"name" varchar(100) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_categories_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "finance_settings" (
	"key" varchar(60) PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by_id" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "finance_type_settings" (
	"request_type_id" text PRIMARY KEY NOT NULL,
	"kind" "finance_kind" NOT NULL,
	"expense_category_id" text NOT NULL,
	"over_budget_policy" "over_budget_policy" DEFAULT 'BLOCK' NOT NULL,
	"require_invoices" boolean DEFAULT false NOT NULL,
	"min_attachments" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_type_settings_min_attachments" CHECK ("finance_type_settings"."min_attachments" between 0 and 20),
	CONSTRAINT "finance_type_settings_invoices_by_kind" CHECK ("finance_type_settings"."kind" not in ('PAYMENT', 'SETTLEMENT') or "finance_type_settings"."require_invoices")
);
--> statement-breakpoint
CREATE TABLE "item_reductions" (
	"id" text PRIMARY KEY NOT NULL,
	"request_id" text NOT NULL,
	"item_id" text,
	"item_name" varchar(200) NOT NULL,
	"approval_id" text,
	"actor_id" text NOT NULL,
	"on_behalf_of_id" text,
	"from_quantity" numeric(10, 2) NOT NULL,
	"from_unit_price" numeric(18, 0) NOT NULL,
	"from_total" numeric(18, 0) NOT NULL,
	"to_quantity" numeric(10, 2) NOT NULL,
	"to_unit_price" numeric(18, 0) NOT NULL,
	"to_total" numeric(18, 0) NOT NULL,
	"reason" varchar(500) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_reductions_only_decrease" CHECK ("item_reductions"."to_quantity" >= 0 and "item_reductions"."to_unit_price" >= 0 and "item_reductions"."to_quantity" <= "item_reductions"."from_quantity" and "item_reductions"."to_unit_price" <= "item_reductions"."from_unit_price" and "item_reductions"."to_total" < "item_reductions"."from_total"),
	CONSTRAINT "item_reductions_reason" CHECK (length(trim("item_reductions"."reason")) > 0)
);
--> statement-breakpoint
CREATE TABLE "payee_bank_accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"bank_name" varchar(200) NOT NULL,
	"holder_name" varchar(200) NOT NULL,
	"account_no_encrypted" text NOT NULL,
	"account_last4" varchar(4) NOT NULL,
	"consent_version" varchar(20) NOT NULL,
	"consent_text_sha256" varchar(64) NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payee_bank_accounts_last4" CHECK ("payee_bank_accounts"."account_last4" ~ '^[0-9]{4}$')
);
--> statement-breakpoint
CREATE TABLE "payment_vouchers" (
	"id" text PRIMARY KEY NOT NULL,
	"request_id" text NOT NULL,
	"requester_id" text NOT NULL,
	"series" varchar(3) NOT NULL,
	"year" integer NOT NULL,
	"number" integer NOT NULL,
	"code" varchar(30) NOT NULL,
	"kind" "voucher_kind" DEFAULT 'PAYMENT' NOT NULL,
	"reverses_id" text,
	"method" "voucher_method" NOT NULL,
	"payee_type" "voucher_payee_type" NOT NULL,
	"payee_user_id" text,
	"payee_name" varchar(200) NOT NULL,
	"payee_address" varchar(300),
	"bank_account_id" text,
	"bank_name" varchar(200),
	"bank_account_no_encrypted" text,
	"bank_account_last4" varchar(4),
	"beneficiary_name" varchar(200),
	"amount" numeric(18, 0) NOT NULL,
	"pit_withholding_amount" numeric(18, 0),
	"description" varchar(500) NOT NULL,
	"attached_documents" integer DEFAULT 0 NOT NULL,
	"accounting_regime" varchar(5) NOT NULL,
	"accounting_policy_ref" varchar(100),
	"status" "voucher_status" DEFAULT 'DRAFT' NOT NULL,
	"prepared_by_id" text NOT NULL,
	"prepared_at" timestamp with time zone DEFAULT now() NOT NULL,
	"chief_signed_by_id" text,
	"chief_signed_at" timestamp with time zone,
	"chief_authorization_id" text,
	"director_signed_by_id" text,
	"director_signed_at" timestamp with time zone,
	"director_authorization_id" text,
	"confirmed_by_id" text,
	"confirmed_at" timestamp with time zone,
	"bank_reference" varchar(50),
	"voided_by_id" text,
	"voided_at" timestamp with time zone,
	"void_reason" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_vouchers_code_unique" UNIQUE("code"),
	CONSTRAINT "payment_vouchers_series" CHECK ("payment_vouchers"."series" in ('PC', 'UNC')),
	CONSTRAINT "payment_vouchers_series_matches_method" CHECK (("payment_vouchers"."series" = 'PC') = ("payment_vouchers"."method" = 'CASH')),
	CONSTRAINT "payment_vouchers_regime" CHECK ("payment_vouchers"."accounting_regime" in ('TT99', 'TT133')),
	CONSTRAINT "payment_vouchers_number_positive" CHECK ("payment_vouchers"."number" > 0),
	CONSTRAINT "payment_vouchers_amount_positive" CHECK ("payment_vouchers"."amount" > 0),
	CONSTRAINT "payment_vouchers_pit" CHECK ("payment_vouchers"."pit_withholding_amount" is null or ("payment_vouchers"."pit_withholding_amount" >= 0 and "payment_vouchers"."pit_withholding_amount" < "payment_vouchers"."amount")),
	CONSTRAINT "payment_vouchers_attached_documents" CHECK ("payment_vouchers"."attached_documents" >= 0),
	CONSTRAINT "payment_vouchers_reversal_link" CHECK (("payment_vouchers"."kind" = 'REVERSAL') = ("payment_vouchers"."reverses_id" is not null)),
	CONSTRAINT "payment_vouchers_transfer_details" CHECK (("payment_vouchers"."method" = 'CASH' and "payment_vouchers"."bank_account_no_encrypted" is null)
        or ("payment_vouchers"."method" = 'TRANSFER' and "payment_vouchers"."bank_name" is not null and "payment_vouchers"."bank_account_no_encrypted" is not null and "payment_vouchers"."bank_account_last4" ~ '^[0-9]{4}$' and "payment_vouchers"."beneficiary_name" is not null)),
	CONSTRAINT "payment_vouchers_segregation" CHECK ("payment_vouchers"."prepared_by_id" <> "payment_vouchers"."requester_id"
        and ("payment_vouchers"."chief_signed_by_id" is null or "payment_vouchers"."chief_signed_by_id" not in ("payment_vouchers"."prepared_by_id", "payment_vouchers"."requester_id"))
        and ("payment_vouchers"."director_signed_by_id" is null or "payment_vouchers"."director_signed_by_id" not in ("payment_vouchers"."prepared_by_id", "payment_vouchers"."requester_id"))
        and ("payment_vouchers"."chief_signed_by_id" is null or "payment_vouchers"."director_signed_by_id" is null or "payment_vouchers"."chief_signed_by_id" <> "payment_vouchers"."director_signed_by_id")
        and ("payment_vouchers"."confirmed_by_id" is null or ("payment_vouchers"."confirmed_by_id" not in ("payment_vouchers"."requester_id", "payment_vouchers"."prepared_by_id", "payment_vouchers"."chief_signed_by_id", "payment_vouchers"."director_signed_by_id")))),
	CONSTRAINT "payment_vouchers_signature_fields" CHECK (("payment_vouchers"."chief_signed_by_id" is null) = ("payment_vouchers"."chief_signed_at" is null)
        and ("payment_vouchers"."director_signed_by_id" is null) = ("payment_vouchers"."director_signed_at" is null)
        and ("payment_vouchers"."chief_authorization_id" is null or "payment_vouchers"."chief_signed_by_id" is not null)
        and ("payment_vouchers"."director_authorization_id" is null or "payment_vouchers"."director_signed_by_id" is not null)),
	CONSTRAINT "payment_vouchers_status_fields" CHECK (case "payment_vouchers"."status"
        when 'DRAFT' then "payment_vouchers"."confirmed_by_id" is null and "payment_vouchers"."voided_by_id" is null and ("payment_vouchers"."chief_signed_by_id" is null or "payment_vouchers"."director_signed_by_id" is null)
        when 'APPROVED' then "payment_vouchers"."chief_signed_by_id" is not null and "payment_vouchers"."director_signed_by_id" is not null and "payment_vouchers"."confirmed_by_id" is null and "payment_vouchers"."voided_by_id" is null
        when 'CONFIRMED' then "payment_vouchers"."chief_signed_by_id" is not null and "payment_vouchers"."director_signed_by_id" is not null and "payment_vouchers"."confirmed_by_id" is not null and "payment_vouchers"."confirmed_at" is not null and "payment_vouchers"."voided_by_id" is null
          and ("payment_vouchers"."method" = 'CASH' or "payment_vouchers"."bank_reference" is not null)
        when 'VOIDED' then "payment_vouchers"."voided_by_id" is not null and "payment_vouchers"."voided_at" is not null and "payment_vouchers"."void_reason" is not null and "payment_vouchers"."confirmed_by_id" is null
      end)
);
--> statement-breakpoint
CREATE TABLE "request_finance" (
	"request_id" text PRIMARY KEY NOT NULL,
	"budget_id" text,
	"settlement_due_date" date,
	"advance_request_id" text,
	"link_voided_at" timestamp with time zone,
	"advance_paid_amount" numeric(18, 0),
	"settlement_difference" numeric(18, 0),
	"settlement_outcome" "settlement_outcome",
	"refund_received_amount" numeric(18, 0),
	"settlement_confirmed_at" timestamp with time zone,
	"settlement_confirmed_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_finance_not_self" CHECK ("request_finance"."advance_request_id" is null or "request_finance"."advance_request_id" <> "request_finance"."request_id"),
	CONSTRAINT "request_finance_outcome_matches_difference" CHECK (("request_finance"."settlement_outcome" is null and "request_finance"."settlement_difference" is null and "request_finance"."advance_paid_amount" is null)
        or ("request_finance"."advance_paid_amount" >= 0 and (
          ("request_finance"."settlement_outcome" = 'PAY_EXTRA' and "request_finance"."settlement_difference" > 0)
          or ("request_finance"."settlement_outcome" = 'REFUND' and "request_finance"."settlement_difference" < 0)
          or ("request_finance"."settlement_outcome" = 'EVEN' and "request_finance"."settlement_difference" = 0)))),
	CONSTRAINT "request_finance_refund_exact" CHECK ("request_finance"."refund_received_amount" is null or ("request_finance"."settlement_outcome" = 'REFUND' and "request_finance"."refund_received_amount" = -"request_finance"."settlement_difference")),
	CONSTRAINT "request_finance_confirmed_fields" CHECK (("request_finance"."settlement_confirmed_at" is null) = ("request_finance"."settlement_confirmed_by_id" is null)
        and ("request_finance"."settlement_confirmed_at" is null or "request_finance"."settlement_outcome" is not null)
        and ("request_finance"."settlement_outcome" is distinct from 'REFUND' or ("request_finance"."settlement_confirmed_at" is null) = ("request_finance"."refund_received_amount" is null)))
);
--> statement-breakpoint
CREATE TABLE "request_invoices" (
	"id" text PRIMARY KEY NOT NULL,
	"request_id" text NOT NULL,
	"template_code" varchar(1) NOT NULL,
	"symbol" varchar(6) NOT NULL,
	"number" varchar(8) NOT NULL,
	"issue_date" date NOT NULL,
	"seller_tax_code" varchar(14) NOT NULL,
	"seller_name" varchar(300) NOT NULL,
	"buyer_tax_code" varchar(14),
	"subtotal_amount" numeric(18, 0) NOT NULL,
	"tax_amount" numeric(18, 0) NOT NULL,
	"total_amount" numeric(18, 0) NOT NULL,
	"payment_method" "invoice_payment_method" NOT NULL,
	"relation" "invoice_relation" DEFAULT 'ORIGINAL' NOT NULL,
	"original_template_code" varchar(1),
	"original_symbol" varchar(6),
	"original_number" varchar(8),
	"vat_non_deductible" boolean DEFAULT false NOT NULL,
	"cit_non_deductible" boolean DEFAULT false NOT NULL,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"attachment_id" text,
	"created_by_id" text NOT NULL,
	"verified_at" timestamp with time zone,
	"verified_by_id" text,
	"verification_result" "invoice_verification",
	"verification_note" varchar(300),
	"voided_at" timestamp with time zone,
	"void_reason" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_invoices_template" CHECK ("request_invoices"."template_code" ~ '^[1-9]$'),
	CONSTRAINT "request_invoices_symbol" CHECK ("request_invoices"."symbol" ~ '^[CK][0-9]{2}[TDLMNBGHXF][A-Z]{2}$'),
	CONSTRAINT "request_invoices_number" CHECK ("request_invoices"."number" ~ '^[1-9][0-9]{0,7}$'),
	CONSTRAINT "request_invoices_seller_tax_code" CHECK ("request_invoices"."seller_tax_code" ~ '^([0-9]{10}(-[0-9]{3})?|[0-9]{12})$'),
	CONSTRAINT "request_invoices_buyer_tax_code" CHECK ("request_invoices"."buyer_tax_code" is null or "request_invoices"."buyer_tax_code" ~ '^[0-9]{10}(-[0-9]{3})?$'),
	CONSTRAINT "request_invoices_amounts" CHECK ("request_invoices"."total_amount" = "request_invoices"."subtotal_amount" + "request_invoices"."tax_amount"
        and ("request_invoices"."relation" = 'ADJUSTMENT' or ("request_invoices"."subtotal_amount" >= 0 and "request_invoices"."tax_amount" >= 0 and "request_invoices"."total_amount" > 0))
        and "request_invoices"."total_amount" <> 0),
	CONSTRAINT "request_invoices_relation_original" CHECK (("request_invoices"."relation" = 'ORIGINAL') = (num_nonnulls("request_invoices"."original_template_code", "request_invoices"."original_symbol", "request_invoices"."original_number") = 0)
        and num_nonnulls("request_invoices"."original_template_code", "request_invoices"."original_symbol", "request_invoices"."original_number") in (0, 3)),
	CONSTRAINT "request_invoices_verified_fields" CHECK (num_nonnulls("request_invoices"."verified_at", "request_invoices"."verified_by_id", "request_invoices"."verification_result") in (0, 3)),
	CONSTRAINT "request_invoices_void_reason" CHECK (("request_invoices"."voided_at" is null) = ("request_invoices"."void_reason" is null))
);
--> statement-breakpoint
CREATE TABLE "spending_authorizations" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" "authorization_scope" NOT NULL,
	"grantor_id" text NOT NULL,
	"grantee_id" text NOT NULL,
	"max_amount" numeric(18, 0) NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date NOT NULL,
	"document_no" varchar(50) NOT NULL,
	"document_date" date NOT NULL,
	"created_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by_id" text,
	CONSTRAINT "spending_authorizations_period" CHECK ("spending_authorizations"."valid_from" <= "spending_authorizations"."valid_to" and "spending_authorizations"."document_date" <= "spending_authorizations"."valid_from"),
	CONSTRAINT "spending_authorizations_amount" CHECK ("spending_authorizations"."max_amount" > 0),
	CONSTRAINT "spending_authorizations_parties" CHECK ("spending_authorizations"."grantor_id" <> "spending_authorizations"."grantee_id"),
	CONSTRAINT "spending_authorizations_revoked" CHECK (("spending_authorizations"."revoked_at" is null) = ("spending_authorizations"."revoked_by_id" is null))
);
--> statement-breakpoint
CREATE TABLE "voucher_counters" (
	"series" varchar(3) NOT NULL,
	"year" integer NOT NULL,
	"last_number" integer NOT NULL,
	CONSTRAINT "voucher_counters_series_year_pk" PRIMARY KEY("series","year"),
	CONSTRAINT "voucher_counters_positive" CHECK ("voucher_counters"."last_number" > 0)
);
--> statement-breakpoint
CREATE TABLE "voucher_receipts" (
	"voucher_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"acknowledged_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "approval_step_assignees" (
	"id" text PRIMARY KEY NOT NULL,
	"step_id" text NOT NULL,
	"sort_order" integer NOT NULL,
	"kind" "assignee_kind" NOT NULL,
	"role" varchar(30),
	"user_id" text,
	"required" boolean DEFAULT false NOT NULL,
	CONSTRAINT "approval_step_assignees_role_matches_kind" CHECK (("approval_step_assignees"."kind" = 'ROLE') = ("approval_step_assignees"."role" is not null)),
	CONSTRAINT "approval_step_assignees_user_matches_kind" CHECK (("approval_step_assignees"."kind" = 'USER') = ("approval_step_assignees"."user_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "request_comments" (
	"id" text PRIMARY KEY NOT NULL,
	"request_id" text NOT NULL,
	"author_id" text NOT NULL,
	"body" varchar(2000) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_followers" (
	"request_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_followers_request_id_user_id_pk" PRIMARY KEY("request_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "legal_representatives" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"title" varchar(100) NOT NULL,
	"valid_from" timestamp with time zone DEFAULT now() NOT NULL,
	"valid_to" timestamp with time zone,
	"appointed_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signature_records" (
	"id" text PRIMARY KEY NOT NULL,
	"certificate_id" text NOT NULL,
	"signer_user_id" text,
	"kind" "certificate_kind" NOT NULL,
	"mode" "sign_mode" DEFAULT 'DIRECT' NOT NULL,
	"on_behalf_of_user_id" text,
	"authorization_id" text,
	"field_name" varchar(100) NOT NULL,
	"reason" varchar(300) NOT NULL,
	"sha256_before" char(64) NOT NULL,
	"sha256_after" char(64) NOT NULL,
	"consent_statement" text,
	"ip_address" varchar(64),
	"user_agent" varchar(500),
	"signed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signer_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"title" varchar(100) NOT NULL,
	"is_deputy" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signing_authorizations" (
	"id" text PRIMARY KEY NOT NULL,
	"grantor_id" text NOT NULL,
	"grantee_id" text NOT NULL,
	"scope" "signing_authorization_scope" NOT NULL,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_to" timestamp with time zone NOT NULL,
	"document_number" varchar(50) NOT NULL,
	"document_storage_key" varchar(36),
	"document_file_name" varchar(255),
	"status" "signing_authorization_status" DEFAULT 'ACTIVE' NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_reason" varchar(300),
	"created_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signing_certificates" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"kind" "certificate_kind" NOT NULL,
	"provider" "certificate_provider" DEFAULT 'INTERNAL_CA' NOT NULL,
	"serial_number" varchar(64) NOT NULL,
	"subject" varchar(500) NOT NULL,
	"certificate_pem" text NOT NULL,
	"encrypted_private_key" text NOT NULL,
	"status" "certificate_status" DEFAULT 'ACTIVE' NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_reason" varchar(300),
	"not_before" timestamp with time zone NOT NULL,
	"not_after" timestamp with time zone NOT NULL,
	"failed_pin_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signing_certificates_serialNumber_unique" UNIQUE("serial_number")
);
--> statement-breakpoint
CREATE TABLE "user_signature_images" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"storage_key" varchar(36) NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signing_envelope_events" (
	"id" text PRIMARY KEY NOT NULL,
	"envelope_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"action" "signing_envelope_event_action" NOT NULL,
	"note" varchar(1000),
	"version" integer,
	"sha256" char(64),
	"ip_address" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signing_envelope_signers" (
	"id" text PRIMARY KEY NOT NULL,
	"envelope_id" text NOT NULL,
	"step_order" integer NOT NULL,
	"user_id" text NOT NULL,
	"kind" "certificate_kind" DEFAULT 'PERSON' NOT NULL,
	"mode" "sign_mode" DEFAULT 'DIRECT' NOT NULL,
	"title" varchar(100) NOT NULL,
	"status" "signing_envelope_signer_status" DEFAULT 'WAITING' NOT NULL,
	"acted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signing_envelope_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"envelope_id" text NOT NULL,
	"version" integer NOT NULL,
	"storage_key" varchar(36) NOT NULL,
	"sha256" char(64) NOT NULL,
	"size_bytes" integer NOT NULL,
	"source_file_name" varchar(255),
	"source_storage_key" varchar(36),
	"source_sha256" char(64),
	"record_id" text,
	"created_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signing_envelope_versions_envelopeId_version_unique" UNIQUE("envelope_id","version")
);
--> statement-breakpoint
CREATE TABLE "signing_envelopes" (
	"id" text PRIMARY KEY NOT NULL,
	"title" varchar(200) NOT NULL,
	"note" varchar(1000),
	"created_by_id" text NOT NULL,
	"status" "signing_envelope_status" DEFAULT 'IN_PROGRESS' NOT NULL,
	"seal_required" boolean DEFAULT false NOT NULL,
	"current_version" integer DEFAULT 1 NOT NULL,
	"completed_at" timestamp with time zone,
	"audit_storage_key" varchar(36),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "approvals" DROP CONSTRAINT "approvals_single_assignee";--> statement-breakpoint
ALTER TABLE "approval_steps" DROP CONSTRAINT "approval_steps_role_matches_type";--> statement-breakpoint
ALTER TABLE "requests" DROP CONSTRAINT "requests_snapshot_after_submit";--> statement-breakpoint
ALTER TABLE "requests" DROP CONSTRAINT "requests_code_after_submit";--> statement-breakpoint
ALTER TABLE "requests" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
UPDATE "requests" SET "status" = CASE "status" WHEN 'PENDING' THEN 'IN_REVIEW' WHEN 'NEEDS_INFO' THEN 'RETURNED' ELSE "status" END;--> statement-breakpoint
ALTER TABLE "requests" ALTER COLUMN "status" SET DEFAULT 'DRAFT'::text;--> statement-breakpoint
DROP TYPE "public"."request_status";--> statement-breakpoint
CREATE TYPE "public"."request_status" AS ENUM('DRAFT', 'IN_REVIEW', 'RETURNED', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED');--> statement-breakpoint
ALTER TABLE "requests" ALTER COLUMN "status" SET DEFAULT 'DRAFT'::"public"."request_status";--> statement-breakpoint
ALTER TABLE "requests" ALTER COLUMN "status" SET DATA TYPE "public"."request_status" USING "status"::"public"."request_status";--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_code_after_submit" CHECK (("requests"."status" = 'DRAFT') or ("requests"."code" is not null and "requests"."submitted_at" is not null));--> statement-breakpoint
DROP INDEX "approvals_one_waiting_per_request";--> statement-breakpoint
DROP INDEX "approvals_approver_role_result_index";--> statement-breakpoint
ALTER TABLE "approvals" ALTER COLUMN "comment" SET DATA TYPE varchar(1000);--> statement-breakpoint
ALTER TABLE "request_items" ALTER COLUMN "amount" DROP EXPRESSION;--> statement-breakpoint
ALTER TABLE "request_items" ALTER COLUMN "unit_price" SET DATA TYPE numeric(18, 0);--> statement-breakpoint
ALTER TABLE "request_items" ALTER COLUMN "amount" SET DATA TYPE numeric(18, 0);--> statement-breakpoint
ALTER TABLE "request_items" ALTER COLUMN "amount" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "request_revisions" ALTER COLUMN "total_amount" SET DATA TYPE numeric(18, 0);--> statement-breakpoint
ALTER TABLE "requests" ALTER COLUMN "total_amount" SET DATA TYPE numeric(18, 0);--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "step_instance_id" text;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "round" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "escalated_from_id" text;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "content_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "signed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "departments" ADD COLUMN "head_id" text;--> statement-breakpoint
ALTER TABLE "approval_steps" ADD COLUMN "mode" "step_mode" DEFAULT 'ONE' NOT NULL;--> statement-breakpoint
ALTER TABLE "approval_steps" ADD COLUMN "quorum" integer;--> statement-breakpoint
ALTER TABLE "approval_steps" ADD COLUMN "condition" jsonb;--> statement-breakpoint
ALTER TABLE "approval_steps" ADD COLUMN "return_target" "return_target" DEFAULT 'REQUESTER' NOT NULL;--> statement-breakpoint
ALTER TABLE "approval_steps" ADD COLUMN "resume_from" "resume_from" DEFAULT 'RETURNING_STEP' NOT NULL;--> statement-breakpoint
ALTER TABLE "approval_steps" ADD COLUMN "requires_signature" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "approval_steps" ADD COLUMN "signer_title" varchar(100);--> statement-breakpoint
ALTER TABLE "approval_steps" ADD COLUMN "sla_hours" integer;--> statement-breakpoint
ALTER TABLE "approval_steps" ADD COLUMN "escalate_after_hours" integer;--> statement-breakpoint
ALTER TABLE "request_types" ADD COLUMN "default_urgency" "request_urgency" DEFAULT 'NORMAL' NOT NULL;--> statement-breakpoint
ALTER TABLE "request_types" ADD COLUMN "allow_over_budget" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "request_types" ADD COLUMN "requires_requester_signature" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "comment_id" text;--> statement-breakpoint
ALTER TABLE "request_items" ADD COLUMN "vat_rate" varchar(3) DEFAULT 'KCT' NOT NULL;--> statement-breakpoint
ALTER TABLE "request_items" ADD COLUMN "tax_amount" numeric(18, 0);--> statement-breakpoint
ALTER TABLE "request_items" ADD COLUMN "total_amount" numeric(18, 0);--> statement-breakpoint
ALTER TABLE "request_items" ADD COLUMN "approved_quantity" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "request_items" ADD COLUMN "approved_unit_price" numeric(18, 0);--> statement-breakpoint
ALTER TABLE "request_items" ADD COLUMN "approved_amount" numeric(18, 0);--> statement-breakpoint
ALTER TABLE "request_items" ADD COLUMN "approved_tax_amount" numeric(18, 0);--> statement-breakpoint
ALTER TABLE "request_items" ADD COLUMN "approved_total_amount" numeric(18, 0);--> statement-breakpoint
ALTER TABLE "request_items" ADD COLUMN "reduction_reason" varchar(500);--> statement-breakpoint
UPDATE "request_items" SET "tax_amount" = 0, "total_amount" = "amount";--> statement-breakpoint
ALTER TABLE "request_items" ALTER COLUMN "tax_amount" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "request_items" ALTER COLUMN "total_amount" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "request_revisions" ADD COLUMN "sha256" varchar(64);--> statement-breakpoint
ALTER TABLE "request_revisions" ADD COLUMN "return_reason" varchar(1000);--> statement-breakpoint
ALTER TABLE "request_revisions" ADD COLUMN "signed_by_id" text;--> statement-breakpoint
ALTER TABLE "request_revisions" ADD COLUMN "signed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "subtotal_amount" numeric(18, 0);--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "tax_amount" numeric(18, 0);--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "approved_amount" numeric(18, 0);--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "payable_amount" numeric(18, 0);--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "paid_amount" numeric(18, 0) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "payment_status" "payment_status";--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "urgency" "request_urgency" DEFAULT 'NORMAL' NOT NULL;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "round" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "cloned_from_id" text;--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "cancel_reason" varchar(500);--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "resubmitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "approval_limits" ADD CONSTRAINT "approval_limits_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_consultations" ADD CONSTRAINT "request_consultations_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_consultations" ADD CONSTRAINT "request_consultations_asked_by_id_user_id_fk" FOREIGN KEY ("asked_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_consultations" ADD CONSTRAINT "request_consultations_asked_to_id_user_id_fk" FOREIGN KEY ("asked_to_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_instances" ADD CONSTRAINT "step_instances_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "step_instances" ADD CONSTRAINT "step_instances_carried_from_id_step_instances_id_fk" FOREIGN KEY ("carried_from_id") REFERENCES "public"."step_instances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_consultations" ADD CONSTRAINT "document_consultations_document_id_outgoing_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."outgoing_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_consultations" ADD CONSTRAINT "document_consultations_asked_by_id_user_id_fk" FOREIGN KEY ("asked_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_consultations" ADD CONSTRAINT "document_consultations_consultee_id_user_id_fk" FOREIGN KEY ("consultee_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_distributions" ADD CONSTRAINT "document_distributions_document_id_outgoing_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."outgoing_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_distributions" ADD CONSTRAINT "document_distributions_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_distributions" ADD CONSTRAINT "document_distributions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_events" ADD CONSTRAINT "document_events_outgoing_id_outgoing_documents_id_fk" FOREIGN KEY ("outgoing_id") REFERENCES "public"."outgoing_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_events" ADD CONSTRAINT "document_events_incoming_id_incoming_documents_id_fk" FOREIGN KEY ("incoming_id") REFERENCES "public"."incoming_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_events" ADD CONSTRAINT "document_events_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_document_id_outgoing_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."outgoing_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_assignments" ADD CONSTRAINT "incoming_assignments_incoming_id_incoming_documents_id_fk" FOREIGN KEY ("incoming_id") REFERENCES "public"."incoming_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_assignments" ADD CONSTRAINT "incoming_assignments_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_assignments" ADD CONSTRAINT "incoming_assignments_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_assignments" ADD CONSTRAINT "incoming_assignments_assigned_by_id_user_id_fk" FOREIGN KEY ("assigned_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_documents" ADD CONSTRAINT "incoming_documents_register_id_document_registers_id_fk" FOREIGN KEY ("register_id") REFERENCES "public"."document_registers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_documents" ADD CONSTRAINT "incoming_documents_source_outgoing_id_outgoing_documents_id_fk" FOREIGN KEY ("source_outgoing_id") REFERENCES "public"."outgoing_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_documents" ADD CONSTRAINT "incoming_documents_received_by_id_user_id_fk" FOREIGN KEY ("received_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_documents" ADD CONSTRAINT "incoming_documents_leader_id_user_id_fk" FOREIGN KEY ("leader_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incoming_documents" ADD CONSTRAINT "incoming_documents_completed_by_id_user_id_fk" FOREIGN KEY ("completed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_legal_representative_id_user_id_fk" FOREIGN KEY ("legal_representative_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_documents" ADD CONSTRAINT "outgoing_documents_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_documents" ADD CONSTRAINT "outgoing_documents_drafter_id_user_id_fk" FOREIGN KEY ("drafter_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_documents" ADD CONSTRAINT "outgoing_documents_reviewer_id_user_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_documents" ADD CONSTRAINT "outgoing_documents_signer_id_user_id_fk" FOREIGN KEY ("signer_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_documents" ADD CONSTRAINT "outgoing_documents_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_documents" ADD CONSTRAINT "outgoing_documents_replies_to_id_incoming_documents_id_fk" FOREIGN KEY ("replies_to_id") REFERENCES "public"."incoming_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_documents" ADD CONSTRAINT "outgoing_documents_corrects_id_outgoing_documents_id_fk" FOREIGN KEY ("corrects_id") REFERENCES "public"."outgoing_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_documents" ADD CONSTRAINT "outgoing_documents_content_initialed_by_id_user_id_fk" FOREIGN KEY ("content_initialed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_documents" ADD CONSTRAINT "outgoing_documents_format_initialed_by_id_user_id_fk" FOREIGN KEY ("format_initialed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_documents" ADD CONSTRAINT "outgoing_documents_register_id_document_registers_id_fk" FOREIGN KEY ("register_id") REFERENCES "public"."document_registers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_documents" ADD CONSTRAINT "outgoing_documents_issued_by_id_user_id_fk" FOREIGN KEY ("issued_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outgoing_documents" ADD CONSTRAINT "outgoing_documents_recalled_by_id_user_id_fk" FOREIGN KEY ("recalled_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_requester_id_user_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_settlement_request_id_requests_id_fk" FOREIGN KEY ("settlement_request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_settled_by_id_user_id_fk" FOREIGN KEY ("settled_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_ledger" ADD CONSTRAINT "budget_ledger_budget_id_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budgets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_ledger" ADD CONSTRAINT "budget_ledger_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_ledger" ADD CONSTRAINT "budget_ledger_voucher_id_payment_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."payment_vouchers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_ledger" ADD CONSTRAINT "budget_ledger_reverses_id_budget_ledger_id_fk" FOREIGN KEY ("reverses_id") REFERENCES "public"."budget_ledger"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_ledger" ADD CONSTRAINT "budget_ledger_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_category_id_expense_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."expense_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_settings" ADD CONSTRAINT "finance_settings_updated_by_id_user_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_type_settings" ADD CONSTRAINT "finance_type_settings_request_type_id_request_types_id_fk" FOREIGN KEY ("request_type_id") REFERENCES "public"."request_types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "finance_type_settings" ADD CONSTRAINT "finance_type_settings_category_fk" FOREIGN KEY ("expense_category_id") REFERENCES "public"."expense_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_reductions" ADD CONSTRAINT "item_reductions_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_reductions" ADD CONSTRAINT "item_reductions_item_id_request_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."request_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_reductions" ADD CONSTRAINT "item_reductions_approval_id_approvals_id_fk" FOREIGN KEY ("approval_id") REFERENCES "public"."approvals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_reductions" ADD CONSTRAINT "item_reductions_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_reductions" ADD CONSTRAINT "item_reductions_on_behalf_of_id_user_id_fk" FOREIGN KEY ("on_behalf_of_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payee_bank_accounts" ADD CONSTRAINT "payee_bank_accounts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_requester_id_user_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_reverses_id_payment_vouchers_id_fk" FOREIGN KEY ("reverses_id") REFERENCES "public"."payment_vouchers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_payee_user_id_user_id_fk" FOREIGN KEY ("payee_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_bank_account_id_payee_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."payee_bank_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_prepared_by_id_user_id_fk" FOREIGN KEY ("prepared_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_chief_signed_by_id_user_id_fk" FOREIGN KEY ("chief_signed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_director_signed_by_id_user_id_fk" FOREIGN KEY ("director_signed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_confirmed_by_id_user_id_fk" FOREIGN KEY ("confirmed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_voided_by_id_user_id_fk" FOREIGN KEY ("voided_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_chief_auth_fk" FOREIGN KEY ("chief_authorization_id") REFERENCES "public"."spending_authorizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_vouchers" ADD CONSTRAINT "payment_vouchers_director_auth_fk" FOREIGN KEY ("director_authorization_id") REFERENCES "public"."spending_authorizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_finance" ADD CONSTRAINT "request_finance_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_finance" ADD CONSTRAINT "request_finance_budget_id_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budgets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_finance" ADD CONSTRAINT "request_finance_advance_request_id_requests_id_fk" FOREIGN KEY ("advance_request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_finance" ADD CONSTRAINT "request_finance_settlement_confirmed_by_id_user_id_fk" FOREIGN KEY ("settlement_confirmed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_invoices" ADD CONSTRAINT "request_invoices_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_invoices" ADD CONSTRAINT "request_invoices_attachment_id_attachments_id_fk" FOREIGN KEY ("attachment_id") REFERENCES "public"."attachments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_invoices" ADD CONSTRAINT "request_invoices_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_invoices" ADD CONSTRAINT "request_invoices_verified_by_id_user_id_fk" FOREIGN KEY ("verified_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spending_authorizations" ADD CONSTRAINT "spending_authorizations_grantor_id_user_id_fk" FOREIGN KEY ("grantor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spending_authorizations" ADD CONSTRAINT "spending_authorizations_grantee_id_user_id_fk" FOREIGN KEY ("grantee_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spending_authorizations" ADD CONSTRAINT "spending_authorizations_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spending_authorizations" ADD CONSTRAINT "spending_authorizations_revoked_by_id_user_id_fk" FOREIGN KEY ("revoked_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voucher_receipts" ADD CONSTRAINT "voucher_receipts_voucher_id_payment_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."payment_vouchers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voucher_receipts" ADD CONSTRAINT "voucher_receipts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_step_assignees" ADD CONSTRAINT "approval_step_assignees_step_id_approval_steps_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."approval_steps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_step_assignees" ADD CONSTRAINT "approval_step_assignees_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_comments" ADD CONSTRAINT "request_comments_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_comments" ADD CONSTRAINT "request_comments_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_followers" ADD CONSTRAINT "request_followers_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_followers" ADD CONSTRAINT "request_followers_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_representatives" ADD CONSTRAINT "legal_representatives_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signature_records" ADD CONSTRAINT "signature_records_certificate_id_signing_certificates_id_fk" FOREIGN KEY ("certificate_id") REFERENCES "public"."signing_certificates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signature_records" ADD CONSTRAINT "signature_records_signer_user_id_user_id_fk" FOREIGN KEY ("signer_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signature_records" ADD CONSTRAINT "signature_records_on_behalf_of_user_id_user_id_fk" FOREIGN KEY ("on_behalf_of_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signature_records" ADD CONSTRAINT "signature_records_authorization_id_signing_authorizations_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."signing_authorizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signer_profiles" ADD CONSTRAINT "signer_profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_authorizations" ADD CONSTRAINT "signing_authorizations_grantor_id_user_id_fk" FOREIGN KEY ("grantor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_authorizations" ADD CONSTRAINT "signing_authorizations_grantee_id_user_id_fk" FOREIGN KEY ("grantee_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_certificates" ADD CONSTRAINT "signing_certificates_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_signature_images" ADD CONSTRAINT "user_signature_images_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_envelope_events" ADD CONSTRAINT "signing_envelope_events_envelope_id_signing_envelopes_id_fk" FOREIGN KEY ("envelope_id") REFERENCES "public"."signing_envelopes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_envelope_events" ADD CONSTRAINT "signing_envelope_events_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_envelope_signers" ADD CONSTRAINT "signing_envelope_signers_envelope_id_signing_envelopes_id_fk" FOREIGN KEY ("envelope_id") REFERENCES "public"."signing_envelopes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_envelope_signers" ADD CONSTRAINT "signing_envelope_signers_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_envelope_versions" ADD CONSTRAINT "signing_envelope_versions_envelope_id_signing_envelopes_id_fk" FOREIGN KEY ("envelope_id") REFERENCES "public"."signing_envelopes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_envelope_versions" ADD CONSTRAINT "signing_envelope_versions_record_id_signature_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."signature_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_envelope_versions" ADD CONSTRAINT "signing_envelope_versions_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signing_envelopes" ADD CONSTRAINT "signing_envelopes_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "request_consultations_request_id_index" ON "request_consultations" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "request_consultations_asked_to_id_answered_at_index" ON "request_consultations" USING btree ("asked_to_id","answered_at");--> statement-breakpoint
CREATE INDEX "step_instances_request_id_round_step_order_index" ON "step_instances" USING btree ("request_id","round","step_order");--> statement-breakpoint
CREATE INDEX "step_instances_status_index" ON "step_instances" USING btree ("status");--> statement-breakpoint
CREATE INDEX "document_consultations_document_id_index" ON "document_consultations" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "document_consultations_consultee_id_answered_at_index" ON "document_consultations" USING btree ("consultee_id","answered_at");--> statement-breakpoint
CREATE INDEX "document_distributions_document_id_index" ON "document_distributions" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "document_events_outgoing_id_created_at_index" ON "document_events" USING btree ("outgoing_id","created_at");--> statement-breakpoint
CREATE INDEX "document_events_incoming_id_created_at_index" ON "document_events" USING btree ("incoming_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "document_registers_year_direction_code_index" ON "document_registers" USING btree ("year","direction","code");--> statement-breakpoint
CREATE UNIQUE INDEX "document_versions_document_id_version_index" ON "document_versions" USING btree ("document_id","version");--> statement-breakpoint
CREATE INDEX "document_versions_sha256_index" ON "document_versions" USING btree ("sha256");--> statement-breakpoint
CREATE INDEX "incoming_assignments_incoming_id_index" ON "incoming_assignments" USING btree ("incoming_id");--> statement-breakpoint
CREATE INDEX "incoming_assignments_user_id_index" ON "incoming_assignments" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "incoming_assignments_department_id_index" ON "incoming_assignments" USING btree ("department_id");--> statement-breakpoint
CREATE UNIQUE INDEX "incoming_assignments_one_active_lead" ON "incoming_assignments" USING btree ("incoming_id") WHERE "incoming_assignments"."role" = 'LEAD' and "incoming_assignments"."active";--> statement-breakpoint
CREATE UNIQUE INDEX "incoming_documents_register_id_arrival_number_index" ON "incoming_documents" USING btree ("register_id","arrival_number");--> statement-breakpoint
CREATE INDEX "incoming_documents_status_index" ON "incoming_documents" USING btree ("status");--> statement-breakpoint
CREATE INDEX "incoming_documents_leader_id_status_index" ON "incoming_documents" USING btree ("leader_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "outgoing_documents_register_id_number_index" ON "outgoing_documents" USING btree ("register_id","number");--> statement-breakpoint
CREATE INDEX "outgoing_documents_status_index" ON "outgoing_documents" USING btree ("status");--> statement-breakpoint
CREATE INDEX "outgoing_documents_drafter_id_index" ON "outgoing_documents" USING btree ("drafter_id");--> statement-breakpoint
CREATE INDEX "outgoing_documents_signer_id_status_index" ON "outgoing_documents" USING btree ("signer_id","status");--> statement-breakpoint
CREATE INDEX "outgoing_documents_reviewer_id_status_index" ON "outgoing_documents" USING btree ("reviewer_id","status");--> statement-breakpoint
CREATE INDEX "advances_requester_id_status_index" ON "advances" USING btree ("requester_id","status");--> statement-breakpoint
CREATE INDEX "budget_ledger_budget_id_created_at_index" ON "budget_ledger" USING btree ("budget_id","created_at");--> statement-breakpoint
CREATE INDEX "budget_ledger_request_id_index" ON "budget_ledger" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "budgets_scope_unique" ON "budgets" USING btree ("department_id","year","category_id");--> statement-breakpoint
CREATE INDEX "item_reductions_request_id_index" ON "item_reductions" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payee_bank_accounts_one_active" ON "payee_bank_accounts" USING btree ("user_id") WHERE "payee_bank_accounts"."revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_vouchers_register_unique" ON "payment_vouchers" USING btree ("series","year","number");--> statement-breakpoint
CREATE INDEX "payment_vouchers_request_id_index" ON "payment_vouchers" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "payment_vouchers_status_index" ON "payment_vouchers" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_vouchers_one_active_reversal" ON "payment_vouchers" USING btree ("reverses_id") WHERE "payment_vouchers"."reverses_id" is not null and "payment_vouchers"."status" <> 'VOIDED';--> statement-breakpoint
CREATE UNIQUE INDEX "request_finance_one_active_settlement" ON "request_finance" USING btree ("advance_request_id") WHERE "request_finance"."advance_request_id" is not null and "request_finance"."link_voided_at" is null;--> statement-breakpoint
CREATE INDEX "request_invoices_request_id_index" ON "request_invoices" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "request_invoices_seller_tax_code_issue_date_index" ON "request_invoices" USING btree ("seller_tax_code","issue_date");--> statement-breakpoint
CREATE UNIQUE INDEX "request_invoices_unique_active" ON "request_invoices" USING btree ("seller_tax_code","template_code","symbol","number") WHERE "request_invoices"."voided_at" is null;--> statement-breakpoint
CREATE INDEX "spending_authorizations_grantee_id_scope_index" ON "spending_authorizations" USING btree ("grantee_id","scope");--> statement-breakpoint
CREATE INDEX "approval_step_assignees_step_id_index" ON "approval_step_assignees" USING btree ("step_id");--> statement-breakpoint
CREATE INDEX "request_comments_request_id_created_at_index" ON "request_comments" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE INDEX "request_followers_user_id_index" ON "request_followers" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "legal_representatives_one_current" ON "legal_representatives" USING btree ((true)) WHERE "legal_representatives"."valid_to" is null;--> statement-breakpoint
CREATE INDEX "signature_records_sha256_after_index" ON "signature_records" USING btree ("sha256_after");--> statement-breakpoint
CREATE INDEX "signature_records_sha256_before_index" ON "signature_records" USING btree ("sha256_before");--> statement-breakpoint
CREATE INDEX "signature_records_signer_user_id_index" ON "signature_records" USING btree ("signer_user_id");--> statement-breakpoint
CREATE INDEX "signing_authorizations_grantee_id_scope_status_index" ON "signing_authorizations" USING btree ("grantee_id","scope","status");--> statement-breakpoint
CREATE INDEX "signing_certificates_user_id_index" ON "signing_certificates" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "signing_certificates_one_active_person" ON "signing_certificates" USING btree ("user_id") WHERE "signing_certificates"."status" = 'ACTIVE' and "signing_certificates"."kind" = 'PERSON';--> statement-breakpoint
CREATE UNIQUE INDEX "signing_certificates_one_active_organization" ON "signing_certificates" USING btree ("kind") WHERE "signing_certificates"."status" = 'ACTIVE' and "signing_certificates"."kind" = 'ORGANIZATION';--> statement-breakpoint
CREATE UNIQUE INDEX "user_signature_images_user" ON "user_signature_images" USING btree ("user_id") WHERE "user_signature_images"."user_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "user_signature_images_organization" ON "user_signature_images" USING btree ((true)) WHERE "user_signature_images"."user_id" is null;--> statement-breakpoint
CREATE INDEX "signing_envelope_events_envelope_id_created_at_index" ON "signing_envelope_events" USING btree ("envelope_id","created_at");--> statement-breakpoint
CREATE INDEX "signing_envelope_signers_envelope_id_step_order_index" ON "signing_envelope_signers" USING btree ("envelope_id","step_order");--> statement-breakpoint
CREATE INDEX "signing_envelope_signers_user_id_status_index" ON "signing_envelope_signers" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "signing_envelopes_created_by_id_created_at_index" ON "signing_envelopes" USING btree ("created_by_id","created_at");--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_step_instance_id_step_instances_id_fk" FOREIGN KEY ("step_instance_id") REFERENCES "public"."step_instances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_escalated_from_id_approvals_id_fk" FOREIGN KEY ("escalated_from_id") REFERENCES "public"."approvals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_head_id_user_id_fk" FOREIGN KEY ("head_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_comment_id_request_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."request_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_revisions" ADD CONSTRAINT "request_revisions_signed_by_id_user_id_fk" FOREIGN KEY ("signed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_cloned_from_id_requests_id_fk" FOREIGN KEY ("cloned_from_id") REFERENCES "public"."requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "approvals_step_instance_id_index" ON "approvals" USING btree ("step_instance_id");--> statement-breakpoint
CREATE UNIQUE INDEX "approvals_one_waiting_per_assignee" ON "approvals" USING btree ("step_instance_id","approver_id") WHERE "approvals"."result" = 'WAITING';--> statement-breakpoint
ALTER TABLE "approval_steps" DROP COLUMN "approver_type";--> statement-breakpoint
ALTER TABLE "approval_steps" DROP COLUMN "approver_role";--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_has_assignee" CHECK (num_nonnulls("approvals"."approver_id", "approvals"."approver_role") >= 1);--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_signature_fields" CHECK (("approvals"."signed_at" is null) = ("approvals"."content_hash" is null));--> statement-breakpoint
ALTER TABLE "approval_steps" ADD CONSTRAINT "approval_steps_quorum_matches_mode" CHECK (("approval_steps"."mode" = 'QUORUM') = ("approval_steps"."quorum" is not null and "approval_steps"."quorum" >= 1));--> statement-breakpoint
ALTER TABLE "approval_steps" ADD CONSTRAINT "approval_steps_sla_positive" CHECK ("approval_steps"."sla_hours" is null or "approval_steps"."sla_hours" > 0);--> statement-breakpoint
ALTER TABLE "approval_steps" ADD CONSTRAINT "approval_steps_escalate_positive" CHECK ("approval_steps"."escalate_after_hours" is null or "approval_steps"."escalate_after_hours" > 0);--> statement-breakpoint
ALTER TABLE "request_items" ADD CONSTRAINT "request_items_vat_rate" CHECK ("request_items"."vat_rate" in ('0', '5', '8', '10', 'KCT'));--> statement-breakpoint
ALTER TABLE "request_items" ADD CONSTRAINT "request_items_amount_formula" CHECK ("request_items"."amount" = round("request_items"."quantity" * "request_items"."unit_price"));--> statement-breakpoint
ALTER TABLE "request_items" ADD CONSTRAINT "request_items_tax_formula" CHECK ("request_items"."tax_amount" = case when "request_items"."vat_rate" in ('5', '8', '10') then round("request_items"."amount" * "request_items"."vat_rate"::numeric / 100) else 0 end);--> statement-breakpoint
ALTER TABLE "request_items" ADD CONSTRAINT "request_items_total_formula" CHECK ("request_items"."total_amount" = "request_items"."amount" + "request_items"."tax_amount");--> statement-breakpoint
ALTER TABLE "request_items" ADD CONSTRAINT "request_items_approved_all_or_none" CHECK (num_nonnulls("request_items"."approved_quantity", "request_items"."approved_unit_price", "request_items"."approved_amount", "request_items"."approved_tax_amount", "request_items"."approved_total_amount") in (0, 5));--> statement-breakpoint
ALTER TABLE "request_items" ADD CONSTRAINT "request_items_approved_not_above_proposed" CHECK ("request_items"."approved_quantity" is null or ("request_items"."approved_quantity" >= 0 and "request_items"."approved_quantity" <= "request_items"."quantity" and "request_items"."approved_unit_price" >= 0 and "request_items"."approved_unit_price" <= "request_items"."unit_price"));--> statement-breakpoint
ALTER TABLE "request_items" ADD CONSTRAINT "request_items_approved_formula" CHECK ("request_items"."approved_quantity" is null or ("request_items"."approved_amount" = round("request_items"."approved_quantity" * "request_items"."approved_unit_price")
        and "request_items"."approved_tax_amount" = case when "request_items"."vat_rate" in ('5', '8', '10') then round("request_items"."approved_amount" * "request_items"."vat_rate"::numeric / 100) else 0 end
        and "request_items"."approved_total_amount" = "request_items"."approved_amount" + "request_items"."approved_tax_amount"));--> statement-breakpoint
ALTER TABLE "request_items" ADD CONSTRAINT "request_items_reduction_has_reason" CHECK ("request_items"."approved_quantity" is null or ("request_items"."approved_quantity" = "request_items"."quantity" and "request_items"."approved_unit_price" = "request_items"."unit_price") or "request_items"."reduction_reason" is not null);--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_draft_has_no_snapshot" CHECK ("requests"."status" <> 'DRAFT' or "requests"."snapshot" is null);--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_totals_formula" CHECK (num_nonnulls("requests"."subtotal_amount", "requests"."tax_amount", "requests"."total_amount") = 0 or (num_nonnulls("requests"."subtotal_amount", "requests"."tax_amount", "requests"."total_amount") = 3 and "requests"."subtotal_amount" >= 0 and "requests"."tax_amount" >= 0 and "requests"."total_amount" = "requests"."subtotal_amount" + "requests"."tax_amount"));--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_approved_within_total" CHECK ("requests"."approved_amount" is null or ("requests"."total_amount" is not null and "requests"."approved_amount" >= 0 and "requests"."approved_amount" <= "requests"."total_amount"));--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_payable_within_approved" CHECK ("requests"."payable_amount" is null or ("requests"."approved_amount" is not null and "requests"."payable_amount" >= 0 and "requests"."payable_amount" <= "requests"."approved_amount"));--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_paid_within_payable" CHECK ("requests"."paid_amount" >= 0 and ("requests"."paid_amount" = 0 or ("requests"."payable_amount" is not null and "requests"."paid_amount" <= "requests"."payable_amount")));--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_payment_status_matches" CHECK (("requests"."payment_status" is null and "requests"."payable_amount" is null)
        or ("requests"."payment_status" = 'NOT_REQUIRED' and "requests"."payable_amount" = 0 and "requests"."paid_amount" = 0)
        or ("requests"."payment_status" = 'UNPAID' and "requests"."payable_amount" > 0 and "requests"."paid_amount" = 0)
        or ("requests"."payment_status" = 'PARTIALLY_PAID' and "requests"."paid_amount" > 0 and "requests"."paid_amount" < "requests"."payable_amount")
        or ("requests"."payment_status" = 'PAID' and "requests"."payable_amount" > 0 and "requests"."paid_amount" = "requests"."payable_amount"));--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_snapshot_after_submit" CHECK ("requests"."status" in ('DRAFT', 'CANCELLED') or "requests"."snapshot" is not null);--> statement-breakpoint
DROP TYPE "public"."approver_type";