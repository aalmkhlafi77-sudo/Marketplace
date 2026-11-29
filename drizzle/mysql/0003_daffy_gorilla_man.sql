CREATE TABLE `variant_attribute_values` (
	`variant_id` varchar(36) NOT NULL,
	`attribute_id` varchar(36) NOT NULL,
	`value` varchar(500) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `variant_attribute_values_variant_id_attribute_id_pk` PRIMARY KEY(`variant_id`,`attribute_id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
ALTER TABLE `variant_attribute_values` ADD CONSTRAINT `variant_attribute_values_variant_id_variants_id_fk` FOREIGN KEY (`variant_id`) REFERENCES `variants`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `variant_attribute_values` ADD CONSTRAINT `variant_attribute_values_attribute_id_catalog_attributes_id_fk` FOREIGN KEY (`attribute_id`) REFERENCES `catalog_attributes`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `variant_attribute_values_filter_idx` ON `variant_attribute_values` (`attribute_id`,`value`,`variant_id`);