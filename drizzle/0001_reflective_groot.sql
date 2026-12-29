CREATE TYPE "public"."budget_activity" AS ENUM('bnc', 'cipav', 'bic-services', 'sales');--> statement-breakpoint
CREATE TYPE "public"."income_certainty" AS ENUM('sure', 'probable', 'uncertain');--> statement-breakpoint
CREATE TYPE "public"."operation_treatment" AS ENUM('spending', 'own-account', 'savings', 'contribution-payment', 'refund', 'not-counted');--> statement-breakpoint
CREATE TABLE "account_balances" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"balance_cents" integer NOT NULL,
	"typed_at" timestamp with time zone NOT NULL,
	"reference_sync_at" timestamp with time zone NOT NULL,
	CONSTRAINT "account_balances_amount_range" CHECK ("account_balances"."balance_cents" between -1000000000 and 1000000000),
	CONSTRAINT "account_balances_reference_order" CHECK ("account_balances"."reference_sync_at" <= "account_balances"."typed_at")
);
--> statement-breakpoint
CREATE TABLE "budget_months" (
	"month" date PRIMARY KEY NOT NULL,
	"activity" "budget_activity" NOT NULL,
	"income_tax_included" boolean NOT NULL,
	"planned_savings_cents" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "budget_month_first_day" CHECK (extract(day from "budget_months"."month") = 1),
	CONSTRAINT "budget_month_savings_range" CHECK ("budget_months"."planned_savings_cents" between 0 and 1000000000)
);
--> statement-breakpoint
CREATE TABLE "budget_revisions" (
	"revision" integer PRIMARY KEY NOT NULL,
	"correction_undo" jsonb,
	"carry" jsonb,
	"creation_key" uuid,
	"creation" jsonb,
	CONSTRAINT "budget_revisions_creation_key_unique" UNIQUE("creation_key"),
	CONSTRAINT "budget_revision_positive" CHECK ("budget_revisions"."revision" > 0),
	CONSTRAINT "budget_revision_creation_pair" CHECK (("budget_revisions"."creation_key" is null) = ("budget_revisions"."creation" is null))
);
--> statement-breakpoint
CREATE TABLE "fixed_charges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"month" date NOT NULL,
	"name" varchar(120) NOT NULL,
	"amount_cents" integer NOT NULL,
	"day" integer NOT NULL,
	"paid_on" date,
	"transaction_id" uuid,
	CONSTRAINT "fixed_charges_transaction_id_unique" UNIQUE("transaction_id"),
	CONSTRAINT "fixed_charges_amount_range" CHECK ("fixed_charges"."amount_cents" between 1 and 1000000000),
	CONSTRAINT "fixed_charges_day_range" CHECK ("fixed_charges"."day" between 1 and 31),
	CONSTRAINT "fixed_charges_nonempty_name" CHECK (length(trim("fixed_charges"."name")) > 0),
	CONSTRAINT "fixed_charges_linked_paid" CHECK ("fixed_charges"."transaction_id" is null or "fixed_charges"."paid_on" is not null)
);
--> statement-breakpoint
CREATE TABLE "incomes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" varchar(120) NOT NULL,
	"amount_cents" integer NOT NULL,
	"account_kind" "account_kind" NOT NULL,
	"certainty" "income_certainty" NOT NULL,
	"expected_on" date NOT NULL,
	"received_on" date,
	"transaction_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "incomes_transaction_id_unique" UNIQUE("transaction_id"),
	CONSTRAINT "incomes_amount_range" CHECK ("incomes"."amount_cents" between 1 and 1000000000),
	CONSTRAINT "incomes_nonempty_source" CHECK (length(trim("incomes"."source")) > 0),
	CONSTRAINT "incomes_received_sure" CHECK ("incomes"."received_on" is null or "incomes"."certainty" = 'sure'),
	CONSTRAINT "incomes_linked_received" CHECK ("incomes"."transaction_id" is null or "incomes"."received_on" is not null)
);
--> statement-breakpoint
CREATE TABLE "operation_corrections" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"treatment" "operation_treatment" NOT NULL,
	"savings_account_id" uuid,
	"answered_at" timestamp with time zone NOT NULL,
	CONSTRAINT "operation_corrections_savings_account" CHECK (("operation_corrections"."treatment" = 'savings') = ("operation_corrections"."savings_account_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "savings_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"balance_cents" integer NOT NULL,
	"balance_updated_on" date NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "savings_accounts_balance_range" CHECK ("savings_accounts"."balance_cents" between 0 and 1000000000),
	CONSTRAINT "savings_accounts_nonempty_name" CHECK (length(trim("savings_accounts"."name")) > 0)
);
--> statement-breakpoint
ALTER TABLE "account_balances" ADD CONSTRAINT "account_balances_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_charges" ADD CONSTRAINT "fixed_charges_month_budget_months_month_fk" FOREIGN KEY ("month") REFERENCES "public"."budget_months"("month") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_charges" ADD CONSTRAINT "fixed_charges_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incomes" ADD CONSTRAINT "incomes_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_corrections" ADD CONSTRAINT "operation_corrections_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation_corrections" ADD CONSTRAINT "operation_corrections_savings_account_id_savings_accounts_id_fk" FOREIGN KEY ("savings_account_id") REFERENCES "public"."savings_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fixed_charges_month" ON "fixed_charges" USING btree ("month");--> statement-breakpoint
CREATE INDEX "incomes_expected_on" ON "incomes" USING btree ("expected_on");