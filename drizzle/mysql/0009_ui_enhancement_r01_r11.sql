ALTER TABLE `stores` ADD `public_region` varchar(120);--> statement-breakpoint
ALTER TABLE `stores` ADD `public_address` text;--> statement-breakpoint
ALTER TABLE `stores` ADD `website_url` varchar(500);--> statement-breakpoint
ALTER TABLE `stores` ADD `working_hours` text;--> statement-breakpoint
ALTER TABLE `stores` ADD `store_social_links_json` json;--> statement-breakpoint
ALTER TABLE `stores` ADD `public_visibility_json` json;--> statement-breakpoint
CREATE TABLE `reviews` (
	`id` varchar(36) NOT NULL,
	`target_type` varchar(16) NOT NULL,
	`product_id` varchar(36),
	`store_id` varchar(36),
	`user_id` varchar(36) NOT NULL,
	`rating` int NOT NULL,
	`title` varchar(160),
	`comment` text,
	`moderation_status` varchar(24) NOT NULL DEFAULT 'visible',
	`moderation_note` text,
	`moderated_by_user_id` varchar(36),
	`moderated_at` datetime(3),
	`report_count` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `reviews_id` PRIMARY KEY(`id`),
	CONSTRAINT `reviews_user_product_uq` UNIQUE(`user_id`,`product_id`),
	CONSTRAINT `reviews_user_store_uq` UNIQUE(`user_id`,`store_id`),
	CONSTRAINT `reviews_type_chk` CHECK((`reviews`.`target_type` = 'product' AND `reviews`.`product_id` IS NOT NULL AND `reviews`.`store_id` IS NULL) OR (`reviews`.`target_type` = 'store' AND `reviews`.`product_id` IS NULL AND `reviews`.`store_id` IS NOT NULL)),
	CONSTRAINT `reviews_rating_chk` CHECK(`reviews`.`rating` between 1 and 5),
	CONSTRAINT `reviews_status_chk` CHECK(`reviews`.`moderation_status` in ('visible', 'hidden', 'rejected')),
	CONSTRAINT `reviews_report_cnt_chk` CHECK(`reviews`.`report_count` >= 0)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `review_reports` (
	`id` varchar(36) NOT NULL,
	`review_id` varchar(36) NOT NULL,
	`reporter_user_id` varchar(36) NOT NULL,
	`reason` varchar(80) NOT NULL,
	`details` text,
	`status` varchar(24) NOT NULL DEFAULT 'open',
	`reviewed_by_user_id` varchar(36),
	`reviewed_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `review_reports_id` PRIMARY KEY(`id`),
	CONSTRAINT `review_reports_review_user_uq` UNIQUE(`review_id`,`reporter_user_id`),
	CONSTRAINT `review_reports_status_chk` CHECK(`review_reports`.`status` in ('open', 'reviewed', 'dismissed'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `wishlist_items` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`product_id` varchar(36) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `wishlist_items_id` PRIMARY KEY(`id`),
	CONSTRAINT `wishlist_user_product_uq` UNIQUE(`user_id`,`product_id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `platform_policies` (
	`id` varchar(36) NOT NULL,
	`slug` varchar(120) NOT NULL,
	`title` varchar(200) NOT NULL,
	`summary` text NOT NULL DEFAULT (''),
	`content` text NOT NULL,
	`policy_type` varchar(48) NOT NULL DEFAULT 'policy',
	`is_published` boolean NOT NULL DEFAULT false,
	`is_draft` boolean NOT NULL DEFAULT true,
	`sort_order` int NOT NULL DEFAULT 0,
	`updated_by_user_id` varchar(36),
	`published_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `platform_policies_id` PRIMARY KEY(`id`),
	CONSTRAINT `platform_policies_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `plat_pol_type_chk` CHECK(`platform_policies`.`policy_type` in ('privacy', 'terms', 'vendor_terms', 'disclaimer', 'policy'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `faq_items` (
	`id` varchar(36) NOT NULL,
	`audience` varchar(24) NOT NULL DEFAULT 'buyer',
	`category` varchar(80) NOT NULL DEFAULT 'عام',
	`question` varchar(300) NOT NULL,
	`answer` text NOT NULL,
	`sort_order` int NOT NULL DEFAULT 0,
	`is_published` boolean NOT NULL DEFAULT true,
	`updated_by_user_id` varchar(36),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `faq_items_id` PRIMARY KEY(`id`),
	CONSTRAINT `faq_audience_chk` CHECK(`faq_items`.`audience` in ('buyer', 'seller', 'all'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `platform_visibility_settings` (
	`id` int NOT NULL DEFAULT 1,
	`policy_json` json NOT NULL,
	`updated_by_user_id` varchar(36),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `platform_visibility_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `vis_settings_singleton` CHECK(`platform_visibility_settings`.`id` = 1)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
ALTER TABLE `reviews` ADD CONSTRAINT `reviews_prod_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reviews` ADD CONSTRAINT `reviews_store_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reviews` ADD CONSTRAINT `reviews_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reviews` ADD CONSTRAINT `reviews_mod_by_fk` FOREIGN KEY (`moderated_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `review_reports` ADD CONSTRAINT `rev_rep_review_fk` FOREIGN KEY (`review_id`) REFERENCES `reviews`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `review_reports` ADD CONSTRAINT `rev_rep_user_fk` FOREIGN KEY (`reporter_user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `review_reports` ADD CONSTRAINT `rev_rep_admin_fk` FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `wishlist_items` ADD CONSTRAINT `wishlist_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `wishlist_items` ADD CONSTRAINT `wishlist_product_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `platform_policies` ADD CONSTRAINT `plat_pol_upd_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `faq_items` ADD CONSTRAINT `faq_upd_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `platform_visibility_settings` ADD CONSTRAINT `vis_set_upd_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `reviews_prod_status_idx` ON `reviews` (`product_id`,`moderation_status`,`created_at`);--> statement-breakpoint
CREATE INDEX `reviews_store_status_idx` ON `reviews` (`store_id`,`moderation_status`,`created_at`);--> statement-breakpoint
CREATE INDEX `review_reports_status_idx` ON `review_reports` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `wishlist_user_date_idx` ON `wishlist_items` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `plat_pol_sort_idx` ON `platform_policies` (`is_published`,`sort_order`);--> statement-breakpoint
CREATE INDEX `faq_pub_sort_idx` ON `faq_items` (`is_published`,`audience`,`sort_order`);
