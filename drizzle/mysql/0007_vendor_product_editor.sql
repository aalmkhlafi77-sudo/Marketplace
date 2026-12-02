ALTER TABLE `products`
  ADD `short_description` text DEFAULT ('') NOT NULL,
  ADD `attribute_settings` json;--> statement-breakpoint
ALTER TABLE `variants`
  ADD `compare_at_price_minor` bigint,
  ADD CONSTRAINT `variants_compare_at_price_chk` CHECK (`compare_at_price_minor` IS NULL OR (`compare_at_price_minor` > `price_minor` AND `compare_at_price_minor` <= 9007199254740991));
