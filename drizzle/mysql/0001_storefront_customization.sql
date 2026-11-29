CREATE TABLE `storefront_customization_revisions` (
	`id` varchar(36) NOT NULL,
	`revision` int NOT NULL,
	`status` text NOT NULL,
	`document` json NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`published_at` datetime(3),
	CONSTRAINT `storefront_customization_revisions_id` PRIMARY KEY(`id`),
	CONSTRAINT `storefront_customization_revisions_revision_unique` UNIQUE(`revision`),
	CONSTRAINT `storefront_customization_revisions_status_chk` CHECK(`storefront_customization_revisions`.`status` in ('draft', 'published', 'previous'))
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
CREATE TABLE `storefront_customization_state` (
	`id` int NOT NULL,
	`draft_revision_id` varchar(36),
	`published_revision_id` varchar(36),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `storefront_customization_state_id` PRIMARY KEY(`id`)
) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--> statement-breakpoint
ALTER TABLE `storefront_customization_revisions` ADD CONSTRAINT `storefront_customization_revisions_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `storefront_customization_state` ADD CONSTRAINT `storefront_customization_state_draft_revision_id_storefront_customization_revisions_id_fk` FOREIGN KEY (`draft_revision_id`) REFERENCES `storefront_customization_revisions`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `storefront_customization_state` ADD CONSTRAINT `storefront_customization_state_published_revision_id_storefront_customization_revisions_id_fk` FOREIGN KEY (`published_revision_id`) REFERENCES `storefront_customization_revisions`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `storefront_customization_revisions_status_idx` ON `storefront_customization_revisions` (`status`,`revision`);