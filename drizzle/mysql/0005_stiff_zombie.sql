CREATE TABLE `message_attachments` (
	`id` varchar(36) NOT NULL,
	`thread_id` varchar(36) NOT NULL,
	`entry_id` varchar(36),
	`uploader_user_id` varchar(36) NOT NULL,
	`storage_key` varchar(80) NOT NULL,
	`display_name` varchar(180) NOT NULL,
	`mime_type` varchar(32) NOT NULL,
	`byte_size` int NOT NULL,
	`sha256` varchar(64) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`expires_at` datetime(3),
	CONSTRAINT `message_attachments_id` PRIMARY KEY(`id`),
	CONSTRAINT `message_attachments_storage_uq` UNIQUE(`storage_key`),
	CONSTRAINT `message_attachments_size_chk` CHECK(`message_attachments`.`byte_size` between 1 and 5242880),
	CONSTRAINT `message_attachments_mime_chk` CHECK(`message_attachments`.`mime_type` in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `message_blocks` (
	`id` varchar(36) NOT NULL,
	`thread_id` varchar(36) NOT NULL,
	`blocker_user_id` varchar(36) NOT NULL,
	`blocked_user_id` varchar(36) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `message_blocks_id` PRIMARY KEY(`id`),
	CONSTRAINT `message_blocks_relationship_uq` UNIQUE(`thread_id`,`blocker_user_id`,`blocked_user_id`),
	CONSTRAINT `message_blocks_distinct_users_chk` CHECK(`message_blocks`.`blocker_user_id` <> `message_blocks`.`blocked_user_id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `message_entries` (
	`id` varchar(36) NOT NULL,
	`thread_id` varchar(36) NOT NULL,
	`sequence_no` bigint unsigned NOT NULL,
	`sender_user_id` varchar(36) NOT NULL,
	`idempotency_key` varchar(128) NOT NULL,
	`request_hash` varchar(64) NOT NULL,
	`body` text NOT NULL DEFAULT (''),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `message_entries_id` PRIMARY KEY(`id`),
	CONSTRAINT `message_entries_sequence_uq` UNIQUE(`thread_id`,`sequence_no`),
	CONSTRAINT `message_entries_idempotency_uq` UNIQUE(`thread_id`,`sender_user_id`,`idempotency_key`),
	CONSTRAINT `message_entries_sequence_chk` CHECK(`message_entries`.`sequence_no` > 0),
	CONSTRAINT `message_entries_body_length_chk` CHECK(char_length(`message_entries`.`body`) <= 10000)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `message_notifications` (
	`id` varchar(36) NOT NULL,
	`recipient_user_id` varchar(36) NOT NULL,
	`thread_id` varchar(36) NOT NULL,
	`entry_id` varchar(36) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`read_at` datetime(3),
	CONSTRAINT `message_notifications_id` PRIMARY KEY(`id`),
	CONSTRAINT `message_notifications_recipient_entry_uq` UNIQUE(`recipient_user_id`,`entry_id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `message_participants` (
	`thread_id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`role` varchar(16) NOT NULL,
	`last_read_sequence` bigint unsigned NOT NULL DEFAULT 0,
	`last_read_at` datetime(3),
	`joined_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `message_participants_thread_id_user_id_pk` PRIMARY KEY(`thread_id`,`user_id`),
	CONSTRAINT `message_participants_role_chk` CHECK(`message_participants`.`role` in ('customer', 'vendor', 'admin')),
	CONSTRAINT `message_participants_read_chk` CHECK(`message_participants`.`last_read_sequence` >= 0)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `message_rate_limits` (
	`actor_user_id` varchar(36) NOT NULL,
	`action` varchar(24) NOT NULL,
	`window_start` datetime(3) NOT NULL,
	`hits` int NOT NULL DEFAULT 0,
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `message_rate_limits_actor_user_id_action_window_start_pk` PRIMARY KEY(`actor_user_id`,`action`,`window_start`),
	CONSTRAINT `message_rate_limits_hits_chk` CHECK(`message_rate_limits`.`hits` >= 0)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `message_reports` (
	`id` varchar(36) NOT NULL,
	`thread_id` varchar(36) NOT NULL,
	`reporter_user_id` varchar(36) NOT NULL,
	`reason` varchar(2000) NOT NULL,
	`status` varchar(16) NOT NULL DEFAULT 'open',
	`reviewed_by_user_id` varchar(36),
	`reviewed_at` datetime(3),
	`review_note` varchar(2000),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `message_reports_id` PRIMARY KEY(`id`),
	CONSTRAINT `message_reports_reporter_thread_uq` UNIQUE(`reporter_user_id`,`thread_id`),
	CONSTRAINT `message_reports_status_chk` CHECK(`message_reports`.`status` in ('open', 'reviewed', 'dismissed')),
	CONSTRAINT `message_reports_reason_chk` CHECK(char_length(trim(`message_reports`.`reason`)) between 1 and 2000)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `message_threads` (
	`id` varchar(36) NOT NULL,
	`thread_key` varchar(64) NOT NULL,
	`kind` varchar(32) NOT NULL,
	`store_id` varchar(36) NOT NULL,
	`customer_user_id` varchar(36),
	`product_id` varchar(36),
	`variant_id` varchar(36),
	`product_title_snapshot` text,
	`variant_sku_snapshot` varchar(191),
	`created_by_user_id` varchar(36) NOT NULL,
	`status` varchar(16) NOT NULL DEFAULT 'open',
	`last_sequence` bigint unsigned NOT NULL DEFAULT 0,
	`last_message_at` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `message_threads_id` PRIMARY KEY(`id`),
	CONSTRAINT `message_threads_key_uq` UNIQUE(`thread_key`),
	CONSTRAINT `message_threads_kind_chk` CHECK(`message_threads`.`kind` in ('customer_vendor', 'vendor_admin')),
	CONSTRAINT `message_threads_status_chk` CHECK(`message_threads`.`status` in ('open', 'closed')),
	CONSTRAINT `message_threads_sequence_chk` CHECK(`message_threads`.`last_sequence` >= 0),
	CONSTRAINT `message_threads_context_chk` CHECK((`message_threads`.`product_id` IS NULL AND `message_threads`.`variant_id` IS NULL) OR `message_threads`.`kind` = 'customer_vendor'),
	CONSTRAINT `message_threads_customer_kind_chk` CHECK((`message_threads`.`kind` = 'customer_vendor' AND `message_threads`.`customer_user_id` IS NOT NULL) OR (`message_threads`.`kind` = 'vendor_admin' AND `message_threads`.`customer_user_id` IS NULL AND `message_threads`.`product_id` IS NULL AND `message_threads`.`variant_id` IS NULL))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
ALTER TABLE `message_attachments` ADD CONSTRAINT `message_attachments_thread_id_message_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `message_threads`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_attachments` ADD CONSTRAINT `message_attachments_entry_id_message_entries_id_fk` FOREIGN KEY (`entry_id`) REFERENCES `message_entries`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_attachments` ADD CONSTRAINT `message_attachments_uploader_user_id_users_id_fk` FOREIGN KEY (`uploader_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_blocks` ADD CONSTRAINT `message_blocks_thread_id_message_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `message_threads`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_blocks` ADD CONSTRAINT `message_blocks_blocker_user_id_users_id_fk` FOREIGN KEY (`blocker_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_blocks` ADD CONSTRAINT `message_blocks_blocked_user_id_users_id_fk` FOREIGN KEY (`blocked_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_entries` ADD CONSTRAINT `message_entries_thread_id_message_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `message_threads`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_entries` ADD CONSTRAINT `message_entries_sender_user_id_users_id_fk` FOREIGN KEY (`sender_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_notifications` ADD CONSTRAINT `message_notifications_recipient_user_id_users_id_fk` FOREIGN KEY (`recipient_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_notifications` ADD CONSTRAINT `message_notifications_thread_id_message_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `message_threads`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_notifications` ADD CONSTRAINT `message_notifications_entry_id_message_entries_id_fk` FOREIGN KEY (`entry_id`) REFERENCES `message_entries`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_participants` ADD CONSTRAINT `message_participants_thread_id_message_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `message_threads`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_participants` ADD CONSTRAINT `message_participants_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_rate_limits` ADD CONSTRAINT `message_rate_limits_actor_user_id_users_id_fk` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_reports` ADD CONSTRAINT `message_reports_thread_id_message_threads_id_fk` FOREIGN KEY (`thread_id`) REFERENCES `message_threads`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_reports` ADD CONSTRAINT `message_reports_reporter_user_id_users_id_fk` FOREIGN KEY (`reporter_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_reports` ADD CONSTRAINT `message_reports_reviewed_by_user_id_users_id_fk` FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_threads` ADD CONSTRAINT `message_threads_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_threads` ADD CONSTRAINT `message_threads_customer_user_id_users_id_fk` FOREIGN KEY (`customer_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_threads` ADD CONSTRAINT `message_threads_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_threads` ADD CONSTRAINT `message_threads_variant_id_variants_id_fk` FOREIGN KEY (`variant_id`) REFERENCES `variants`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `message_threads` ADD CONSTRAINT `message_threads_created_by_user_id_users_id_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `message_attachments_entry_idx` ON `message_attachments` (`entry_id`);--> statement-breakpoint
CREATE INDEX `message_attachments_thread_uploader_idx` ON `message_attachments` (`thread_id`,`uploader_user_id`);--> statement-breakpoint
CREATE INDEX `message_blocks_thread_idx` ON `message_blocks` (`thread_id`);--> statement-breakpoint
CREATE INDEX `message_blocks_actor_idx` ON `message_blocks` (`blocker_user_id`,`blocked_user_id`);--> statement-breakpoint
CREATE INDEX `message_entries_sender_date_idx` ON `message_entries` (`sender_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `message_notifications_recipient_unread_idx` ON `message_notifications` (`recipient_user_id`,`read_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `message_notifications_thread_date_idx` ON `message_notifications` (`thread_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `message_participants_user_thread_idx` ON `message_participants` (`user_id`,`thread_id`);--> statement-breakpoint
CREATE INDEX `message_rate_limits_updated_idx` ON `message_rate_limits` (`updated_at`);--> statement-breakpoint
CREATE INDEX `message_reports_status_date_idx` ON `message_reports` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `message_reports_thread_date_idx` ON `message_reports` (`thread_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `message_threads_store_date_idx` ON `message_threads` (`store_id`,`last_message_at`);--> statement-breakpoint
CREATE INDEX `message_threads_customer_date_idx` ON `message_threads` (`customer_user_id`,`last_message_at`);--> statement-breakpoint
CREATE INDEX `message_threads_kind_status_idx` ON `message_threads` (`kind`,`status`,`last_message_at`);