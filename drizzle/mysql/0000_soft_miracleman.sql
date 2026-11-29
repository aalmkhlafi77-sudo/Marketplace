CREATE TABLE `accounts` (
	`id` varchar(36) NOT NULL,
	`code` varchar(64) NOT NULL,
	`kind` text NOT NULL,
	`label` text NOT NULL,
	`currency` text NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `accounts_code_unique` UNIQUE(`code`),
	CONSTRAINT `accounts_kind_chk` CHECK(`accounts`.`kind` in ('asset', 'liability', 'equity', 'revenue', 'expense'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`actor_user_id` varchar(36),
	`action` text NOT NULL,
	`entity` text,
	`entity_id` text,
	`details` json,
	`ip` text,
	CONSTRAINT `audit_log_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `brands` (
	`id` varchar(36) NOT NULL,
	`name` text NOT NULL,
	`slug` varchar(191) NOT NULL,
	`logo_path` text,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `brands_id` PRIMARY KEY(`id`),
	CONSTRAINT `brands_slug_unique` UNIQUE(`slug`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `catalog_attributes` (
	`id` varchar(36) NOT NULL,
	`name` text NOT NULL,
	`slug` varchar(191) NOT NULL,
	`value_type` text NOT NULL DEFAULT ('text'),
	`options` json NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `catalog_attributes_id` PRIMARY KEY(`id`),
	CONSTRAINT `catalog_attributes_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `catalog_attributes_type_chk` CHECK(`catalog_attributes`.`value_type` in ('text', 'number', 'boolean', 'select'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` varchar(36) NOT NULL,
	`parent_id` varchar(36),
	`name` text NOT NULL,
	`slug` varchar(191) NOT NULL,
	`icon` text,
	`image_path` text,
	`position` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `categories_slug_unique` UNIQUE(`slug`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `cities` (
	`id` varchar(36) NOT NULL,
	`slug` varchar(191) NOT NULL,
	`name` text NOT NULL,
	`position` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `cities_id` PRIMARY KEY(`id`),
	CONSTRAINT `cities_slug_unique` UNIQUE(`slug`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `idempotency_keys` (
	`scope` varchar(64) NOT NULL,
	`key` varchar(191) NOT NULL,
	`request_hash` text NOT NULL,
	`response_status` int NOT NULL,
	`response_body` json,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`expires_at` datetime(3) NOT NULL,
	CONSTRAINT `idempotency_keys_scope_key_pk` PRIMARY KEY(`scope`,`key`),
	CONSTRAINT `idempotency_status_chk` CHECK(`idempotency_keys`.`response_status` between 100 and 599)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `inbox_processed` (
	`event_id` varchar(36) NOT NULL,
	`consumer_id` varchar(128) NOT NULL,
	`topic` text NOT NULL,
	`processed_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `inbox_processed_event_id_consumer_id_pk` PRIMARY KEY(`event_id`,`consumer_id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `journals` (
	`id` varchar(36) NOT NULL,
	`kind` text NOT NULL,
	`reference` text,
	`currency` text NOT NULL,
	`occurred_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`metadata` json,
	`idempotency_key` varchar(191),
	`idempotency_fingerprint` text,
	CONSTRAINT `journals_id` PRIMARY KEY(`id`),
	CONSTRAINT `journals_idempotency_key_unique` UNIQUE(`idempotency_key`),
	CONSTRAINT `journals_kind_chk` CHECK(`journals`.`kind` in ('sale', 'refund', 'commission', 'subscription', 'withdrawal', 'adjustment'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `measurement_units` (
	`id` varchar(36) NOT NULL,
	`name` text NOT NULL,
	`slug` varchar(191) NOT NULL,
	`symbol` text NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `measurement_units_id` PRIMARY KEY(`id`),
	CONSTRAINT `measurement_units_slug_unique` UNIQUE(`slug`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` varchar(36) NOT NULL,
	`order_id` varchar(36) NOT NULL,
	`variant_id` varchar(36) NOT NULL,
	`qty` int NOT NULL,
	`unit_price_minor` bigint NOT NULL,
	`line_total_minor` bigint NOT NULL,
	`store_id` varchar(36) NOT NULL,
	CONSTRAINT `order_items_id` PRIMARY KEY(`id`),
	CONSTRAINT `order_items_variant_uq` UNIQUE(`order_id`,`variant_id`),
	CONSTRAINT `order_items_qty_chk` CHECK(`order_items`.`qty` > 0),
	CONSTRAINT `order_items_price_chk` CHECK(`order_items`.`unit_price_minor` between 0 and 9007199254740991 and `order_items`.`line_total_minor` between 0 and 9007199254740991)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` varchar(36) NOT NULL,
	`store_id` varchar(36) NOT NULL,
	`buyer_user_id` varchar(36) NOT NULL,
	`status` text NOT NULL,
	`total_minor` bigint NOT NULL,
	`currency` text NOT NULL,
	`commission_bps` int NOT NULL,
	`vendor_share_minor` bigint NOT NULL,
	`platform_share_minor` bigint NOT NULL,
	`quote_hash` text NOT NULL,
	`idempotency_key` varchar(191),
	`failure_reason` text,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `orders_idempotency_key_unique` UNIQUE(`idempotency_key`),
	CONSTRAINT `orders_status_chk` CHECK(`orders`.`status` in ('pending_payment', 'paid', 'cancelled')),
	CONSTRAINT `orders_shares_chk` CHECK(`orders`.`total_minor` between 0 and 9007199254740991 AND `orders`.`vendor_share_minor` between 0 and 9007199254740991 AND `orders`.`platform_share_minor` between 0 and 9007199254740991 AND `orders`.`vendor_share_minor` + `orders`.`platform_share_minor` = `orders`.`total_minor`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `outbox_events` (
	`id` varchar(36) NOT NULL,
	`topic` varchar(191) NOT NULL,
	`aggregate_type` text NOT NULL,
	`aggregate_id` text NOT NULL,
	`payload` json NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`dispatched_at` datetime(3),
	`attempts` int NOT NULL DEFAULT 0,
	`lease_until` datetime(3),
	`claim_token` text,
	CONSTRAINT `outbox_events_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `payment_operations` (
	`id` varchar(36) NOT NULL,
	`intent_type` varchar(64) NOT NULL,
	`intent_id` varchar(36) NOT NULL,
	`method` text NOT NULL,
	`status` text NOT NULL,
	`amount_minor` bigint NOT NULL,
	`currency` text NOT NULL,
	`failure_code` text,
	`captured_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`metadata` json,
	`active_guard` int GENERATED ALWAYS AS (CASE WHEN status IN ('pending', 'unknown') THEN 1 ELSE NULL END) VIRTUAL,
	CONSTRAINT `payment_operations_id` PRIMARY KEY(`id`),
	CONSTRAINT `payment_operations_active_uq` UNIQUE(`intent_type`,`intent_id`,`active_guard`),
	CONSTRAINT `payment_operations_status_chk` CHECK(`payment_operations`.`status` in ('pending', 'succeeded', 'failed', 'unknown')),
	CONSTRAINT `payment_operations_amount_chk` CHECK(`payment_operations`.`amount_minor` between 0 and 9007199254740991)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `platform_profile` (
	`id` int NOT NULL DEFAULT 1,
	`availability_mode` text NOT NULL,
	`commerce_mode` text NOT NULL,
	`revenue_mode` text NOT NULL,
	`currency` text NOT NULL,
	`shipping_enabled` boolean NOT NULL,
	`payment_methods` json NOT NULL,
	`commission_bps` int,
	`version` int NOT NULL DEFAULT 1,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`created_by` varchar(36),
	`locked_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `platform_profile_id` PRIMARY KEY(`id`),
	CONSTRAINT `platform_profile_singleton` CHECK(`platform_profile`.`id` = 1),
	CONSTRAINT `platform_profile_availability_chk` CHECK(`platform_profile`.`availability_mode` in ('quantity', 'catalog')),
	CONSTRAINT `platform_profile_commerce_chk` CHECK(`platform_profile`.`commerce_mode` in ('orders', 'direct_contact')),
	CONSTRAINT `platform_profile_revenue_chk` CHECK(`platform_profile`.`revenue_mode` in ('commission', 'subscription')),
	CONSTRAINT `platform_profile_currency_chk` CHECK(`platform_profile`.`currency` in ('SAR', 'AED', 'USD', 'EUR', 'KWD', 'QAR', 'BHD', 'OMR', 'JOD', 'EGP')),
	CONSTRAINT `platform_profile_commission_bps_chk` CHECK((`platform_profile`.`revenue_mode` = 'commission' AND `platform_profile`.`commission_bps` IS NOT NULL AND `platform_profile`.`commission_bps` BETWEEN 0 AND 10000) OR (`platform_profile`.`revenue_mode` = 'subscription' AND `platform_profile`.`commission_bps` IS NULL))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `postings` (
	`id` varchar(36) NOT NULL,
	`journal_id` varchar(36) NOT NULL,
	`account_id` varchar(36) NOT NULL,
	`side` text NOT NULL,
	`amount_minor` bigint NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `postings_id` PRIMARY KEY(`id`),
	CONSTRAINT `postings_side_chk` CHECK(`postings`.`side` in ('debit', 'credit')),
	CONSTRAINT `postings_amount_chk` CHECK(`postings`.`amount_minor` between 1 and 9007199254740991)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `product_attribute_values` (
	`product_id` varchar(36) NOT NULL,
	`attribute_id` varchar(36) NOT NULL,
	`value` text NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `product_attribute_values_product_id_attribute_id_pk` PRIMARY KEY(`product_id`,`attribute_id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `product_images` (
	`id` varchar(36) NOT NULL,
	`product_id` varchar(36) NOT NULL,
	`path` text NOT NULL,
	`mime_type` text NOT NULL,
	`byte_size` int NOT NULL,
	`sha256` text NOT NULL,
	`position` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `product_images_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `products` (
	`id` varchar(36) NOT NULL,
	`store_id` varchar(36) NOT NULL,
	`title` text NOT NULL,
	`slug` varchar(191) NOT NULL,
	`description` text NOT NULL DEFAULT (''),
	`editorial_status` text NOT NULL DEFAULT ('draft'),
	`product_type` text NOT NULL DEFAULT ('simple'),
	`show_price` boolean NOT NULL DEFAULT true,
	`category_id` varchar(36),
	`brand_id` varchar(36),
	`unit_id` varchar(36),
	`city_id` varchar(36),
	`availability_state` text NOT NULL DEFAULT ('available'),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `products_id` PRIMARY KEY(`id`),
	CONSTRAINT `products_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `products_editorial_chk` CHECK(`products`.`editorial_status` in ('draft', 'published', 'archived')),
	CONSTRAINT `products_type_chk` CHECK(`products`.`product_type` in ('simple', 'variable')),
	CONSTRAINT `products_availability_chk` CHECK(`products`.`availability_state` in ('available', 'unavailable_hidden', 'coming_soon'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `payment_attempts` (
	`id` varchar(36) NOT NULL,
	`operation_id` varchar(36),
	`provider` text NOT NULL,
	`provider_ref` text,
	`status` text NOT NULL,
	`amount_minor` bigint NOT NULL,
	`currency` text NOT NULL,
	`idempotency_key` varchar(191) NOT NULL,
	`failure_code` text,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`metadata` json,
	CONSTRAINT `payment_attempts_id` PRIMARY KEY(`id`),
	CONSTRAINT `payment_attempts_idempotency_key_unique` UNIQUE(`idempotency_key`),
	CONSTRAINT `provider_attempts_status_chk` CHECK(`payment_attempts`.`status` in ('pending', 'succeeded', 'failed', 'unknown')),
	CONSTRAINT `provider_attempts_amount_chk` CHECK(`payment_attempts`.`amount_minor` between 0 and 9007199254740991)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `reservations` (
	`id` varchar(36) NOT NULL,
	`order_id` varchar(36) NOT NULL,
	`variant_id` varchar(36) NOT NULL,
	`qty` int NOT NULL,
	`status` varchar(32) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`released_at` datetime(3),
	CONSTRAINT `reservations_id` PRIMARY KEY(`id`),
	CONSTRAINT `reservations_status_chk` CHECK(`reservations`.`status` in ('active', 'committed', 'released', 'expired')),
	CONSTRAINT `reservations_qty_chk` CHECK(`reservations`.`qty` > 0)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` varchar(64) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`expires_at` datetime(3) NOT NULL,
	`last_seen_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `sessions_token_hash` PRIMARY KEY(`token_hash`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `stores` (
	`id` varchar(36) NOT NULL,
	`owner_user_id` varchar(36) NOT NULL,
	`name` text NOT NULL,
	`slug` varchar(191) NOT NULL,
	`description` text NOT NULL DEFAULT (''),
	`status` text NOT NULL DEFAULT ('registered'),
	`city_id` varchar(36),
	`contact_channels` json NOT NULL,
	`hold_reason` text,
	`review_note` text,
	`reviewed_by` varchar(36),
	`reviewed_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `stores_id` PRIMARY KEY(`id`),
	CONSTRAINT `stores_owner_user_id_unique` UNIQUE(`owner_user_id`),
	CONSTRAINT `stores_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `stores_status_chk` CHECK(`stores`.`status` in ('registered', 'pending_review', 'approved', 'selling_enabled', 'on_hold', 'disabled')),
	CONSTRAINT `stores_slug_chk` CHECK(length(`stores`.`slug`) between 3 and 60)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `users` (
	`id` varchar(36) NOT NULL,
	`email` varchar(254) NOT NULL,
	`password_hash` text NOT NULL,
	`role` text NOT NULL,
	`display_name` text NOT NULL,
	`status` text NOT NULL DEFAULT ('active'),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email_key` UNIQUE(`email`),
	CONSTRAINT `users_role_chk` CHECK(`users`.`role` in ('admin', 'vendor', 'customer')),
	CONSTRAINT `users_status_chk` CHECK(`users`.`status` in ('active', 'disabled'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `variants` (
	`id` varchar(36) NOT NULL,
	`product_id` varchar(36) NOT NULL,
	`sku` varchar(191) NOT NULL,
	`color` text,
	`size` text,
	`price_minor` bigint NOT NULL,
	`stock_on_hand` int,
	`stock_reserved` int,
	`position` int NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `variants_id` PRIMARY KEY(`id`),
	CONSTRAINT `variants_product_sku_key` UNIQUE(`product_id`,`sku`),
	CONSTRAINT `variants_price_chk` CHECK(`variants`.`price_minor` between 0 and 9007199254740991),
	CONSTRAINT `variants_stock_pair_chk` CHECK((`variants`.`stock_on_hand` IS NULL AND `variants`.`stock_reserved` IS NULL) OR (`variants`.`stock_on_hand` IS NOT NULL AND `variants`.`stock_reserved` IS NOT NULL AND `variants`.`stock_on_hand` >= 0 AND `variants`.`stock_reserved` >= 0))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
ALTER TABLE `categories` ADD CONSTRAINT `categories_parent_id_categories_id_fk` FOREIGN KEY (`parent_id`) REFERENCES `categories`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_variant_id_variants_id_fk` FOREIGN KEY (`variant_id`) REFERENCES `variants`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_buyer_user_id_users_id_fk` FOREIGN KEY (`buyer_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `platform_profile` ADD CONSTRAINT `platform_profile_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `postings` ADD CONSTRAINT `postings_journal_id_journals_id_fk` FOREIGN KEY (`journal_id`) REFERENCES `journals`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `postings` ADD CONSTRAINT `postings_account_id_accounts_id_fk` FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `product_attribute_values` ADD CONSTRAINT `product_attribute_values_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `product_attribute_values` ADD CONSTRAINT `product_attribute_values_attribute_id_catalog_attributes_id_fk` FOREIGN KEY (`attribute_id`) REFERENCES `catalog_attributes`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `product_images` ADD CONSTRAINT `product_images_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_category_id_categories_id_fk` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_brand_id_brands_id_fk` FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_unit_id_measurement_units_id_fk` FOREIGN KEY (`unit_id`) REFERENCES `measurement_units`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_city_id_cities_id_fk` FOREIGN KEY (`city_id`) REFERENCES `cities`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payment_attempts` ADD CONSTRAINT `payment_attempts_operation_id_payment_operations_id_fk` FOREIGN KEY (`operation_id`) REFERENCES `payment_operations`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reservations` ADD CONSTRAINT `reservations_variant_id_variants_id_fk` FOREIGN KEY (`variant_id`) REFERENCES `variants`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stores` ADD CONSTRAINT `stores_owner_user_id_users_id_fk` FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stores` ADD CONSTRAINT `stores_city_id_cities_id_fk` FOREIGN KEY (`city_id`) REFERENCES `cities`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stores` ADD CONSTRAINT `stores_reviewed_by_users_id_fk` FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `variants` ADD CONSTRAINT `variants_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `order_items_store_idx` ON `order_items` (`store_id`);--> statement-breakpoint
CREATE INDEX `order_items_variant_idx` ON `order_items` (`variant_id`);--> statement-breakpoint
CREATE INDEX `orders_store_idx` ON `orders` (`store_id`);--> statement-breakpoint
CREATE INDEX `orders_buyer_idx` ON `orders` (`buyer_user_id`);--> statement-breakpoint
CREATE INDEX `outbox_events_topic_idx` ON `outbox_events` (`topic`,`created_at`);--> statement-breakpoint
CREATE INDEX `outbox_events_pending_idx` ON `outbox_events` (`dispatched_at`);--> statement-breakpoint
CREATE INDEX `outbox_events_lease_idx` ON `outbox_events` (`lease_until`);--> statement-breakpoint
CREATE INDEX `postings_journal_idx` ON `postings` (`journal_id`);--> statement-breakpoint
CREATE INDEX `postings_account_idx` ON `postings` (`account_id`);--> statement-breakpoint
CREATE INDEX `product_attribute_values_attribute_idx` ON `product_attribute_values` (`attribute_id`);--> statement-breakpoint
CREATE INDEX `product_images_product_idx` ON `product_images` (`product_id`);--> statement-breakpoint
CREATE INDEX `products_store_idx` ON `products` (`store_id`);--> statement-breakpoint
CREATE INDEX `products_category_idx` ON `products` (`category_id`);--> statement-breakpoint
CREATE INDEX `provider_attempts_op_idx` ON `payment_attempts` (`operation_id`);--> statement-breakpoint
CREATE INDEX `reservations_order_idx` ON `reservations` (`order_id`);--> statement-breakpoint
CREATE INDEX `reservations_variant_idx` ON `reservations` (`variant_id`);--> statement-breakpoint
CREATE INDEX `reservations_active_idx` ON `reservations` (`status`,`expires_at`);--> statement-breakpoint
CREATE INDEX `sessions_user_id_idx` ON `sessions` (`user_id`);
--> statement-breakpoint
ALTER TABLE `idempotency_keys` MODIFY `scope` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL, MODIFY `key` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
--> statement-breakpoint
ALTER TABLE `journals` MODIFY `idempotency_key` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL;
--> statement-breakpoint
ALTER TABLE `payment_attempts` MODIFY `idempotency_key` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
--> statement-breakpoint
ALTER TABLE `orders` MODIFY `idempotency_key` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL;
--> statement-breakpoint
ALTER TABLE `inbox_processed` MODIFY `consumer_id` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
--> statement-breakpoint
ALTER TABLE `variants` MODIFY `sku` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL;
