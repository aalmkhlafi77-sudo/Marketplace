ALTER TABLE "platform_profile" ADD COLUMN "currency" text NOT NULL DEFAULT 'SAR';--> statement-breakpoint
ALTER TABLE "platform_profile" ADD CONSTRAINT "platform_profile_currency_chk" CHECK ("platform_profile"."currency" in ('SAR', 'AED', 'USD', 'EUR', 'KWD', 'QAR', 'BHD', 'OMR', 'JOD', 'EGP'));--> statement-breakpoint
ALTER TABLE "platform_profile" ALTER COLUMN "currency" DROP DEFAULT;
