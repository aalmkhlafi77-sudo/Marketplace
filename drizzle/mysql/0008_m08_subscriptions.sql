CREATE TABLE `subscription_history` (
	`id` varchar(36) NOT NULL,
	`subscription_id` varchar(36),
	`request_id` varchar(36),
	`store_id` varchar(36) NOT NULL,
	`actor_user_id` varchar(36),
	`event_type` varchar(48) NOT NULL,
	`previous_status` varchar(24),
	`new_status` varchar(24),
	`previous_plan_id` varchar(36),
	`new_plan_id` varchar(36),
	`details_json` json,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `subscription_history_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `subscription_notification_logs` (
	`id` varchar(36) NOT NULL,
	`subscription_id` varchar(36),
	`store_id` varchar(36) NOT NULL,
	`vendor_user_id` varchar(36) NOT NULL,
	`event_type` varchar(48) NOT NULL,
	`dedupe_key` varchar(128) NOT NULL,
	`channel` varchar(24) NOT NULL DEFAULT 'in_app',
	`status` varchar(24) NOT NULL DEFAULT 'sent',
	`title` varchar(255) NOT NULL,
	`body` text NOT NULL,
	`thread_id` varchar(36),
	`message_entry_id` varchar(36),
	`sent_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `subscription_notification_logs_id` PRIMARY KEY(`id`),
	CONSTRAINT `sub_notif_logs_dedupe_uq` UNIQUE(`dedupe_key`),
	CONSTRAINT `sub_notif_logs_channel_chk` CHECK(`subscription_notification_logs`.`channel` in ('in_app', 'email', 'whatsapp', 'sms')),
	CONSTRAINT `sub_notif_logs_status_chk` CHECK(`subscription_notification_logs`.`status` in ('sent', 'skipped', 'queued_external', 'failed'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `subscription_notification_settings` (
	`id` int NOT NULL DEFAULT 1,
	`enabled` boolean NOT NULL DEFAULT true,
	`days_before_expiry_json` json NOT NULL,
	`repeat_cooldown_hours` int NOT NULL DEFAULT 24,
	`templates_json` json NOT NULL,
	`channels_config_json` json NOT NULL,
	`updated_by_user_id` varchar(36),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `subscription_notification_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `sub_notif_settings_singleton` CHECK(`subscription_notification_settings`.`id` = 1),
	CONSTRAINT `sub_notif_cooldown_chk` CHECK(`subscription_notification_settings`.`repeat_cooldown_hours` between 1 and 720)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `subscription_payments` (
	`id` varchar(36) NOT NULL,
	`subscription_id` varchar(36),
	`request_id` varchar(36),
	`store_id` varchar(36) NOT NULL,
	`plan_id` varchar(36),
	`plan_name_snapshot` text NOT NULL,
	`payment_status` varchar(24) NOT NULL,
	`amount_minor` bigint NOT NULL DEFAULT 0,
	`currency` varchar(8) NOT NULL DEFAULT 'SAR',
	`payment_ref` varchar(191),
	`paid_at` datetime(3),
	`recorded_by_user_id` varchar(36),
	`idempotency_key` varchar(128) NOT NULL,
	`note` text,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `subscription_payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `sub_pay_idem_uq` UNIQUE(`idempotency_key`),
	CONSTRAINT `sub_pay_status_chk` CHECK(`subscription_payments`.`payment_status` in ('not_required', 'unpaid', 'pending', 'paid', 'failed', 'refunded')),
	CONSTRAINT `sub_pay_amount_chk` CHECK(`subscription_payments`.`amount_minor` between 0 and 9007199254740991)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `subscription_plans` (
	`id` varchar(36) NOT NULL,
	`slug` varchar(191) NOT NULL,
	`name` text NOT NULL,
	`short_description` text NOT NULL DEFAULT (''),
	`description` text NOT NULL DEFAULT (''),
	`icon` varchar(64) NOT NULL DEFAULT '',
	`accent_color` varchar(24) NOT NULL DEFAULT '',
	`plan_kind` varchar(16) NOT NULL DEFAULT 'paid',
	`price_minor` bigint NOT NULL DEFAULT 0,
	`currency` varchar(8) NOT NULL DEFAULT 'SAR',
	`duration_value` int NOT NULL,
	`duration_unit` varchar(16) NOT NULL DEFAULT 'months',
	`trial_days` int NOT NULL DEFAULT 0,
	`max_products` int NOT NULL DEFAULT 10,
	`features_json` json NOT NULL,
	`terms_text` text NOT NULL DEFAULT (''),
	`sort_order` int NOT NULL DEFAULT 0,
	`is_active` boolean NOT NULL DEFAULT true,
	`allow_new_signups` boolean NOT NULL DEFAULT true,
	`is_public` boolean NOT NULL DEFAULT true,
	`is_featured` boolean NOT NULL DEFAULT false,
	`is_archived` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `subscription_plans_id` PRIMARY KEY(`id`),
	CONSTRAINT `subscription_plans_slug_unique` UNIQUE(`slug`),
	CONSTRAINT `sub_plans_kind_chk` CHECK(`subscription_plans`.`plan_kind` in ('free', 'paid')),
	CONSTRAINT `sub_plans_unit_chk` CHECK(`subscription_plans`.`duration_unit` in ('days', 'months', 'years')),
	CONSTRAINT `sub_plans_duration_chk` CHECK(`subscription_plans`.`duration_value` > 0),
	CONSTRAINT `sub_plans_trial_chk` CHECK(`subscription_plans`.`trial_days` >= 0),
	CONSTRAINT `sub_plans_max_products_chk` CHECK(`subscription_plans`.`max_products` >= 0),
	CONSTRAINT `sub_plans_price_chk` CHECK(`subscription_plans`.`price_minor` between 0 and 9007199254740991 AND (`subscription_plans`.`plan_kind` <> 'free' OR `subscription_plans`.`price_minor` = 0))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `subscription_requests` (
	`id` varchar(36) NOT NULL,
	`ref_number` varchar(40) NOT NULL,
	`store_id` varchar(36) NOT NULL,
	`requested_by_user_id` varchar(36) NOT NULL,
	`current_subscription_id` varchar(36),
	`current_plan_id` varchar(36),
	`target_plan_id` varchar(36) NOT NULL,
	`request_type` varchar(24) NOT NULL,
	`request_status` varchar(24) NOT NULL DEFAULT 'pending_review',
	`payment_status` varchar(24) NOT NULL DEFAULT 'unpaid',
	`amount_minor` bigint NOT NULL DEFAULT 0,
	`currency` varchar(8) NOT NULL DEFAULT 'SAR',
	`payment_reference` varchar(191),
	`duration_value_snapshot` int NOT NULL,
	`duration_unit_snapshot` varchar(16) NOT NULL,
	`max_products_snapshot` int NOT NULL,
	`plan_name_snapshot` text NOT NULL,
	`plan_kind_snapshot` varchar(16) NOT NULL DEFAULT 'paid',
	`features_snapshot_json` json NOT NULL,
	`terms_snapshot` text NOT NULL DEFAULT (''),
	`trial_days_snapshot` int NOT NULL DEFAULT 0,
	`vendor_notes` text,
	`rejection_reason` text,
	`decision_note` text,
	`decided_by_user_id` varchar(36),
	`decided_at` datetime(3),
	`effective_starts_at` datetime(3),
	`effective_expires_at` datetime(3),
	`pending_guard` int GENERATED ALWAYS AS (CASE WHEN request_status = 'pending_review' THEN 1 ELSE NULL END) STORED,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `subscription_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `sub_req_ref_uq` UNIQUE(`ref_number`),
	CONSTRAINT `sub_req_store_pending_uq` UNIQUE(`store_id`,`pending_guard`),
	CONSTRAINT `sub_req_type_chk` CHECK(`subscription_requests`.`request_type` in ('new', 'free', 'trial', 'renewal', 'upgrade', 'downgrade', 'reactivation')),
	CONSTRAINT `sub_req_status_chk` CHECK(`subscription_requests`.`request_status` in ('pending_review', 'approved', 'rejected', 'cancelled', 'completed')),
	CONSTRAINT `sub_req_pay_chk` CHECK(`subscription_requests`.`payment_status` in ('not_required', 'unpaid', 'pending', 'paid', 'failed', 'refunded')),
	CONSTRAINT `sub_req_kind_chk` CHECK(`subscription_requests`.`plan_kind_snapshot` in ('free', 'paid')),
	CONSTRAINT `sub_req_amount_chk` CHECK(`subscription_requests`.`amount_minor` between 0 and 9007199254740991)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `vendor_commercial_profiles` (
	`store_id` varchar(36) NOT NULL,
	`commercial_reg_number` varchar(120),
	`tax_number` varchar(120),
	`national_id_or_residence` varchar(120),
	`business_address` text,
	`bank_iban` varchar(80),
	`extra_fields_json` json NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `vendor_commercial_profiles_store_id` PRIMARY KEY(`store_id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `vendor_documents` (
	`id` varchar(36) NOT NULL,
	`store_id` varchar(36) NOT NULL,
	`doc_type` varchar(48) NOT NULL,
	`label` varchar(180) NOT NULL,
	`storage_key` varchar(80) NOT NULL,
	`original_name` varchar(180) NOT NULL,
	`mime_type` varchar(32) NOT NULL,
	`byte_size` int NOT NULL,
	`sha256` varchar(64) NOT NULL,
	`status` varchar(24) NOT NULL DEFAULT 'pending',
	`rejection_reason` text,
	`reviewed_by_user_id` varchar(36),
	`reviewed_at` datetime(3),
	`uploaded_by_user_id` varchar(36) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `vendor_documents_id` PRIMARY KEY(`id`),
	CONSTRAINT `vendor_docs_storage_uq` UNIQUE(`storage_key`),
	CONSTRAINT `vendor_docs_status_chk` CHECK(`vendor_documents`.`status` in ('pending', 'approved', 'rejected')),
	CONSTRAINT `vendor_docs_type_chk` CHECK(`vendor_documents`.`doc_type` in ('commercial_reg', 'identity', 'tax_certificate', 'freelance_doc', 'other')),
	CONSTRAINT `vendor_docs_size_chk` CHECK(`vendor_documents`.`byte_size` between 1 and 5242880),
	CONSTRAINT `vendor_docs_mime_chk` CHECK(`vendor_documents`.`mime_type` in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `vendor_registration_settings` (
	`id` int NOT NULL DEFAULT 1,
	`fields_config_json` json NOT NULL,
	`require_active_subscription` boolean NOT NULL DEFAULT false,
	`allow_public_plan_selection_on_register` boolean NOT NULL DEFAULT true,
	`require_documents_before_store_approval` boolean NOT NULL DEFAULT false,
	`max_document_size_bytes` int NOT NULL DEFAULT 5242880,
	`updated_by_user_id` varchar(36),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `vendor_registration_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `vendor_reg_settings_singleton` CHECK(`vendor_registration_settings`.`id` = 1),
	CONSTRAINT `vendor_reg_settings_size_chk` CHECK(`vendor_registration_settings`.`max_document_size_bytes` between 102400 and 5242880)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `vendor_subscriptions` (
	`id` varchar(36) NOT NULL,
	`store_id` varchar(36) NOT NULL,
	`plan_id` varchar(36) NOT NULL,
	`status` varchar(24) NOT NULL,
	`plan_name_snapshot` text NOT NULL,
	`plan_kind_snapshot` varchar(16) NOT NULL,
	`price_minor_snapshot` bigint NOT NULL,
	`currency_snapshot` varchar(8) NOT NULL,
	`duration_value_snapshot` int NOT NULL,
	`duration_unit_snapshot` varchar(16) NOT NULL,
	`max_products_snapshot` int NOT NULL,
	`features_snapshot_json` json NOT NULL,
	`terms_snapshot` text NOT NULL DEFAULT (''),
	`starts_at` datetime(3) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`is_free_plan` boolean NOT NULL DEFAULT false,
	`is_trial` boolean NOT NULL DEFAULT false,
	`trial_consumed_at` datetime(3),
	`free_plan_activated_count` int NOT NULL DEFAULT 0,
	`is_over_limit_blocked` boolean NOT NULL DEFAULT false,
	`excess_products_count` int NOT NULL DEFAULT 0,
	`manual_payment_status` varchar(24) NOT NULL DEFAULT 'not_required',
	`manual_payment_ref` varchar(191),
	`paid_amount_minor` bigint,
	`admin_note` text,
	`suspension_reason` text,
	`suspended_at` datetime(3),
	`last_request_id` varchar(36),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `vendor_subscriptions_id` PRIMARY KEY(`id`),
	CONSTRAINT `vendor_subs_store_uq` UNIQUE(`store_id`),
	CONSTRAINT `vendor_subs_status_chk` CHECK(`vendor_subscriptions`.`status` in ('active', 'trial_active', 'expired', 'suspended')),
	CONSTRAINT `vendor_subs_kind_chk` CHECK(`vendor_subscriptions`.`plan_kind_snapshot` in ('free', 'paid')),
	CONSTRAINT `vendor_subs_unit_chk` CHECK(`vendor_subscriptions`.`duration_unit_snapshot` in ('days', 'months', 'years')),
	CONSTRAINT `vendor_subs_max_chk` CHECK(`vendor_subscriptions`.`max_products_snapshot` >= 0 AND `vendor_subscriptions`.`excess_products_count` >= 0),
	CONSTRAINT `vendor_subs_pay_status_chk` CHECK(`vendor_subscriptions`.`manual_payment_status` in ('not_required', 'unpaid', 'pending', 'paid', 'failed', 'refunded'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
ALTER TABLE `subscription_history` ADD CONSTRAINT `sub_hist_sub_fk` FOREIGN KEY (`subscription_id`) REFERENCES `vendor_subscriptions`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_history` ADD CONSTRAINT `sub_hist_req_fk` FOREIGN KEY (`request_id`) REFERENCES `subscription_requests`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_history` ADD CONSTRAINT `sub_hist_store_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_history` ADD CONSTRAINT `sub_hist_actor_fk` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_notification_logs` ADD CONSTRAINT `sub_nlog_sub_fk` FOREIGN KEY (`subscription_id`) REFERENCES `vendor_subscriptions`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_notification_logs` ADD CONSTRAINT `sub_nlog_store_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_notification_logs` ADD CONSTRAINT `sub_nlog_user_fk` FOREIGN KEY (`vendor_user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_notification_logs` ADD CONSTRAINT `sub_nlog_thread_fk` FOREIGN KEY (`thread_id`) REFERENCES `message_threads`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_notification_logs` ADD CONSTRAINT `sub_nlog_entry_fk` FOREIGN KEY (`message_entry_id`) REFERENCES `message_entries`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_notification_settings` ADD CONSTRAINT `sub_nset_upd_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_payments` ADD CONSTRAINT `sub_pay_sub_fk` FOREIGN KEY (`subscription_id`) REFERENCES `vendor_subscriptions`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_payments` ADD CONSTRAINT `sub_pay_req_fk` FOREIGN KEY (`request_id`) REFERENCES `subscription_requests`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_payments` ADD CONSTRAINT `sub_pay_store_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_payments` ADD CONSTRAINT `sub_pay_plan_fk` FOREIGN KEY (`plan_id`) REFERENCES `subscription_plans`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_payments` ADD CONSTRAINT `sub_pay_actor_fk` FOREIGN KEY (`recorded_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_requests` ADD CONSTRAINT `sub_req_store_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_requests` ADD CONSTRAINT `sub_req_by_fk` FOREIGN KEY (`requested_by_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_requests` ADD CONSTRAINT `sub_req_cur_sub_fk` FOREIGN KEY (`current_subscription_id`) REFERENCES `vendor_subscriptions`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_requests` ADD CONSTRAINT `sub_req_cur_plan_fk` FOREIGN KEY (`current_plan_id`) REFERENCES `subscription_plans`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_requests` ADD CONSTRAINT `sub_req_tgt_plan_fk` FOREIGN KEY (`target_plan_id`) REFERENCES `subscription_plans`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subscription_requests` ADD CONSTRAINT `sub_req_dec_by_fk` FOREIGN KEY (`decided_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vendor_commercial_profiles` ADD CONSTRAINT `v_comm_store_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vendor_documents` ADD CONSTRAINT `v_docs_store_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vendor_documents` ADD CONSTRAINT `v_docs_rev_fk` FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vendor_documents` ADD CONSTRAINT `v_docs_upl_fk` FOREIGN KEY (`uploaded_by_user_id`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vendor_registration_settings` ADD CONSTRAINT `v_reg_set_upd_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vendor_subscriptions` ADD CONSTRAINT `v_subs_store_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `vendor_subscriptions` ADD CONSTRAINT `v_subs_plan_fk` FOREIGN KEY (`plan_id`) REFERENCES `subscription_plans`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `sub_history_store_date_idx` ON `subscription_history` (`store_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `sub_history_sub_date_idx` ON `subscription_history` (`subscription_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `sub_notif_logs_store_date_idx` ON `subscription_notification_logs` (`store_id`,`sent_at`);--> statement-breakpoint
CREATE INDEX `sub_pay_store_date_idx` ON `subscription_payments` (`store_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `sub_pay_status_date_idx` ON `subscription_payments` (`payment_status`,`created_at`);--> statement-breakpoint
CREATE INDEX `sub_plans_sort_idx` ON `subscription_plans` (`is_archived`,`is_active`,`sort_order`);--> statement-breakpoint
CREATE INDEX `sub_req_store_date_idx` ON `subscription_requests` (`store_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `sub_req_status_date_idx` ON `subscription_requests` (`request_status`,`created_at`);--> statement-breakpoint
CREATE INDEX `vendor_docs_store_type_idx` ON `vendor_documents` (`store_id`,`doc_type`,`created_at`);--> statement-breakpoint
CREATE INDEX `vendor_docs_status_idx` ON `vendor_documents` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `vendor_subs_plan_idx` ON `vendor_subscriptions` (`plan_id`);--> statement-breakpoint
CREATE INDEX `vendor_subs_status_exp_idx` ON `vendor_subscriptions` (`status`,`expires_at`);
