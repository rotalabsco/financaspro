CREATE TYPE "public"."BankAccountKind" AS ENUM('CORRENTE', 'BENEFICIO');--> statement-breakpoint
CREATE TABLE "recurrence_amortizations" (
	"id" text PRIMARY KEY NOT NULL,
	"recurrence_group_id" text NOT NULL,
	"transaction_id" text NOT NULL,
	"paid_at" date NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"installments_removed" integer NOT NULL,
	"installment_total_before" integer NOT NULL,
	"installment_total_after" integer NOT NULL,
	"installment_amount_before" numeric(12, 2) NOT NULL,
	"installment_amount_after" numeric(12, 2),
	"created_at" timestamp (3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD COLUMN "kind" "BankAccountKind" DEFAULT 'CORRENTE' NOT NULL;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD COLUMN "initial_balance" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "recurrence_amortizations" ADD CONSTRAINT "recurrence_amortizations_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "recurrence_amortizations_group_idx" ON "recurrence_amortizations" USING btree ("recurrence_group_id" text_ops);