CREATE TYPE "public"."account_kind" AS ENUM('personal', 'professional');--> statement-breakpoint
CREATE TYPE "public"."connection_status" AS ENUM('active', 'expired', 'closed');--> statement-breakpoint
CREATE TYPE "public"."sync_status" AS ENUM('running', 'succeeded', 'failed', 'interrupted');--> statement-breakpoint
CREATE TYPE "public"."sync_strategy" AS ENUM('longest', 'default');--> statement-breakpoint
CREATE TYPE "public"."transaction_direction" AS ENUM('credit', 'debit');--> statement-breakpoint
CREATE TYPE "public"."transaction_source" AS ENUM('bank');--> statement-breakpoint
CREATE TYPE "public"."transaction_status" AS ENUM('booked', 'pending');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identification_hash" text NOT NULL,
	"connection_id" uuid NOT NULL,
	"uid" text NOT NULL,
	"kind" "account_kind" NOT NULL,
	"kind_set_by_owner" boolean DEFAULT false NOT NULL,
	"iban_last4" varchar(4),
	"currency" varchar(3),
	"product" text,
	"cash_account_type" text,
	"last_booked_sync_at" timestamp with time zone,
	"needs_full_history" boolean DEFAULT true NOT NULL,
	CONSTRAINT "accounts_identification_hash_unique" UNIQUE("identification_hash")
);
--> statement-breakpoint
CREATE TABLE "auth_attempts" (
	"state_hash" varchar(64) PRIMARY KEY NOT NULL,
	"requested_kind" "account_kind" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" text NOT NULL,
	"requested_kind" "account_kind" NOT NULL,
	"valid_until" timestamp with time zone NOT NULL,
	"status" "connection_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"status" "sync_status" NOT NULL,
	"strategy" "sync_strategy" NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"pages" integer,
	"received" integer,
	"inserted" integer,
	"already_known" integer,
	"repeated_in_fetch" integer,
	"pending" integer,
	"ignored_by_status" jsonb,
	"unreadable" integer,
	"error_code" text
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"source" "transaction_source" NOT NULL,
	"status" "transaction_status" NOT NULL,
	"pending_unverified" boolean DEFAULT false NOT NULL,
	"dedup_key" varchar(64),
	"entry_reference" text,
	"amount_cents" bigint NOT NULL,
	"currency" varchar(3) NOT NULL,
	"direction" "transaction_direction" NOT NULL,
	"booking_date" date,
	"transaction_date" date,
	"value_date" date,
	"effective_date" date NOT NULL,
	"label" text,
	"counterparty" text,
	"bank_code" text,
	"first_seen_at" timestamp with time zone NOT NULL,
	CONSTRAINT "transactions_status_dedup_key" CHECK (("transactions"."status" = 'booked') = ("transactions"."dedup_key" is not null)),
	CONSTRAINT "transactions_safe_amount_cents" CHECK ("transactions"."amount_cents" between 0 and 9007199254740991)
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_connection_id_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sync_runs_one_running" ON "sync_runs" USING btree ("account_id") WHERE "sync_runs"."status" = 'running';--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_booked_key" ON "transactions" USING btree ("account_id","dedup_key") WHERE "transactions"."status" = 'booked';--> statement-breakpoint
CREATE INDEX "transactions_account_status_date" ON "transactions" USING btree ("account_id","status","effective_date");