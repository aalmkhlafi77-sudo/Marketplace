CREATE TABLE `inquiry_events` (
	`id` varchar(36) NOT NULL,
	`store_id` varchar(36) NOT NULL,
	`product_id` varchar(36) NOT NULL,
	`variant_id` varchar(36),
	`channel_type` varchar(24) NOT NULL,
	`event_type` varchar(32) NOT NULL DEFAULT 'contact_started',
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `inquiry_events_id` PRIMARY KEY(`id`),
	CONSTRAINT `inquiry_events_event_type_chk` CHECK(`inquiry_events`.`event_type` = 'contact_started')
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
ALTER TABLE `products` DROP CONSTRAINT `products_editorial_chk`;--> statement-breakpoint
ALTER TABLE `products` ADD `review_note` text;--> statement-breakpoint
ALTER TABLE `products` ADD `reviewed_by` varchar(36);--> statement-breakpoint
ALTER TABLE `products` ADD `reviewed_at` datetime(3);--> statement-breakpoint
ALTER TABLE `stores` ADD `logo_path` text;--> statement-breakpoint
ALTER TABLE `stores` ADD `cover_path` text;--> statement-breakpoint
ALTER TABLE `inquiry_events` ADD CONSTRAINT `inquiry_events_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inquiry_events` ADD CONSTRAINT `inquiry_events_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `inquiry_events` ADD CONSTRAINT `inquiry_events_variant_id_variants_id_fk` FOREIGN KEY (`variant_id`) REFERENCES `variants`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `inquiry_events_store_date_idx` ON `inquiry_events` (`store_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `inquiry_events_product_date_idx` ON `inquiry_events` (`product_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_editorial_chk` CHECK (`products`.`editorial_status` in ('draft', 'pending_review', 'published', 'rejected', 'archived'));--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_reviewed_by_users_id_fk` FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;