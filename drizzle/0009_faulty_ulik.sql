ALTER TABLE "inbox_processed" ADD COLUMN "consumer_id" text;--> statement-breakpoint
UPDATE "inbox_processed" SET "consumer_id" = 'legacy' WHERE "consumer_id" IS NULL;--> statement-breakpoint
ALTER TABLE "inbox_processed" ALTER COLUMN "consumer_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "inbox_processed" DROP CONSTRAINT "inbox_processed_pkey";--> statement-breakpoint
ALTER TABLE "inbox_processed" ADD CONSTRAINT "inbox_processed_event_id_consumer_id_pk" PRIMARY KEY("event_id","consumer_id");--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "store_id" uuid;--> statement-breakpoint
UPDATE "order_items" SET "store_id" = (
  SELECT p."store_id" FROM "variants" v
  JOIN "products" p ON v."product_id" = p."id"
  WHERE v."id" = "order_items"."variant_id"
);--> statement-breakpoint
ALTER TABLE "order_items" ALTER COLUMN "store_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_items_store_idx" ON "order_items" USING btree("store_id");--> statement-breakpoint
CREATE TABLE "reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	"status" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"released_at" timestamp with time zone,
	CONSTRAINT "reservations_status_chk" CHECK ("reservations"."status" in ('active', 'committed', 'released', 'expired')),
	CONSTRAINT "reservations_qty_chk" CHECK ("reservations"."qty" > 0)
);
--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_variant_id_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."variants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reservations_order_idx" ON "reservations" USING btree("order_id");--> statement-breakpoint
CREATE INDEX "reservations_variant_idx" ON "reservations" USING btree("variant_id");--> statement-breakpoint
CREATE INDEX "reservations_active_idx" ON "reservations" USING btree("status","expires_at");--> statement-breakpoint
