-- Expand reusable catalog attributes while preserving existing string options and product values.
-- Existing single-value attribute rows remain valid; the widened key permits multiple values per product.
ALTER TABLE `catalog_attributes`
  ADD COLUMN `display_type` varchar(16) NOT NULL DEFAULT 'select',
  ADD COLUMN `show_on_product` boolean NOT NULL DEFAULT true,
  ADD COLUMN `use_in_filters` boolean NOT NULL DEFAULT true,
  ADD COLUMN `use_in_variants` boolean NOT NULL DEFAULT false,
  ADD COLUMN `swatch_size` varchar(16) NOT NULL DEFAULT 'medium',
  ADD COLUMN `option_metadata` json NOT NULL DEFAULT ('{}'),
  ADD CONSTRAINT `catalog_attributes_display_chk` CHECK (`display_type` in ('select', 'buttons', 'color', 'image')),
  ADD CONSTRAINT `catalog_attributes_swatch_size_chk` CHECK (`swatch_size` in ('small', 'medium', 'large'));
--> statement-breakpoint
ALTER TABLE `product_images`
  ADD COLUMN `color_value` varchar(80) NULL,
  ADD COLUMN `variant_id` varchar(36) NULL,
  ADD CONSTRAINT `product_images_variant_fk` FOREIGN KEY (`variant_id`) REFERENCES `variants` (`id`) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE `product_attribute_values`
  DROP PRIMARY KEY,
  MODIFY COLUMN `value` varchar(500) NOT NULL,
  ADD PRIMARY KEY (`product_id`, `attribute_id`, `value`);
--> statement-breakpoint
CREATE TABLE `category_attributes` (
  `category_id` varchar(36) NOT NULL,
  `attribute_id` varchar(36) NOT NULL,
  `position` int NOT NULL DEFAULT 0,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT `category_attributes_category_attribute_pk` PRIMARY KEY (`category_id`, `attribute_id`),
  CONSTRAINT `category_attributes_category_fk` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE CASCADE,
  CONSTRAINT `category_attributes_attribute_fk` FOREIGN KEY (`attribute_id`) REFERENCES `catalog_attributes` (`id`) ON DELETE CASCADE,
  INDEX `category_attributes_attribute_idx` (`attribute_id`, `category_id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
