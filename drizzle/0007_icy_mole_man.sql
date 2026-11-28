CREATE TABLE "inbox_processed" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"topic" text NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"intent_type" text NOT NULL,
	"intent_id" uuid NOT NULL,
	"method" text NOT NULL,
	"status" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"failure_code" text,
	"captured_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"metadata" jsonb,
	CONSTRAINT "payment_operations_status_chk" CHECK ("payment_operations"."status" in ('pending', 'succeeded', 'failed', 'unknown')),
	CONSTRAINT "payment_operations_amount_chk" CHECK ("payment_operations"."amount_minor" >= 0)
);
--> statement-breakpoint
ALTER TABLE "payment_attempts" DROP CONSTRAINT "payment_attempts_status_chk";--> statement-breakpoint
ALTER TABLE "payment_attempts" DROP CONSTRAINT "payment_attempts_amount_chk";--> statement-breakpoint
ALTER TABLE "journals" ADD COLUMN "idempotency_fingerprint" text;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD COLUMN "lease_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD COLUMN "claim_token" text;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD COLUMN "operation_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_operations_active_uq" ON "payment_operations" USING btree ("intent_type","intent_id") WHERE "payment_operations"."status" in ('pending', 'unknown');--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_operation_id_payment_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "public"."payment_operations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "outbox_events_lease_idx" ON "outbox_events" USING btree ("lease_until");--> statement-breakpoint
CREATE INDEX "provider_attempts_op_idx" ON "payment_attempts" USING btree ("operation_id");--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "provider_attempts_status_chk" CHECK ("payment_attempts"."status" in ('pending', 'succeeded', 'failed', 'unknown'));--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "provider_attempts_amount_chk" CHECK ("payment_attempts"."amount_minor" >= 0);