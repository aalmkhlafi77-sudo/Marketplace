-- R01–R11 / 0009 — production phpMyAdmin alternative for owner review.
-- Select u820178529_marketplace in phpMyAdmin and keep FK checks enabled.
-- Use a fresh session in the approved write freeze with a verified backup.
-- Use either this import or the official CLI once. The lock protects this
-- importer from itself; it does not replace operational coordination with CLI.
-- DDL commits implicitly: if interrupted, inspect the ledger and schema.
-- Never retry over partial DDL or manually mark it as applied.
-- SHA-256 of exact Marketplace 0009 migration: 1980ae69f11bc3bd83f3a9075ef1bdfff0082d4f12b51354772706ce44b0ea13
DELIMITER $$
BEGIN NOT ATOMIC
  DECLARE lock_held INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    IF lock_held = 1 THEN DO RELEASE_LOCK('marketplace:0009:phpmyadmin'); END IF;
    RESIGNAL;
  END;

  IF NOT (DATABASE() <=> 'u820178529_marketplace') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Select the approved Marketplace database';
  END IF;
  IF VERSION() NOT REGEXP '^11[.]8[.]9-MariaDB' OR @@session.foreign_key_checks <> 1 OR @@session.check_constraint_checks <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Unexpected engine version or constraint enforcement is disabled';
  END IF;
  SELECT GET_LOCK('marketplace:0009:phpmyadmin', 0) INTO lock_held;
  IF COALESCE(lock_held,0) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Another 0009 import is in progress';
  END IF;
  IF (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('reviews', 'review_reports', 'wishlist_items', 'platform_policies', 'faq_items', 'platform_visibility_settings')) <> 0 OR (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stores' AND COLUMN_NAME IN ('public_region', 'public_address', 'website_url', 'working_hours', 'store_social_links_json', 'public_visibility_json')) <> 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='0009 objects already exist; inspect the migration state';
  END IF;
  IF (SELECT COUNT(*) FROM __drizzle_migrations) <> 9 OR (SELECT COUNT(DISTINCT created_at) FROM __drizzle_migrations WHERE
        (created_at=1795954955326 AND BINARY hash='867df309f584e0e08226d1b12ac9dc42a4e4a5aac8a8b0ad173e62c6346ef789') OR
        (created_at=1795985627397 AND BINARY hash='698114c3ff5c9643a6baac085fc8036d546108dccc29bfe823e3b4040df6f574') OR
        (created_at=1795990329028 AND BINARY hash='cd00003a987ca50cb47c5d5daaf73f7a835edb847c7f915dc3346ada57d24c41') OR
        (created_at=1795990606118 AND BINARY hash='7672795c4045041bc1156cb3f751613d725dc8ee6db747fe47f4c365550b7a07') OR
        (created_at=1796066026633 AND BINARY hash='87a443999d145ed72aa8ac78d9867f8ea5ddcc3df6962636fb002ac3e1f55501') OR
        (created_at=1796191594313 AND BINARY hash='5c7374213a07c419db67e1fc4a84e7f333a23efba66209de76c35fefed1a5bb8') OR
        (created_at=1796244550020 AND BINARY hash='5ba8e676a27eb346a1b33db3a4b631d6deb240becab018ea0860cb3aa83600e1') OR
        (created_at=1796246108850 AND BINARY hash='6db1eb878fd931511d8f7c6aef3367b21934170097acb615ba5e5f9d7a919019') OR
        (created_at=1796295583909 AND BINARY hash='27caedb930e3ead033d5d8762c425a42e9c410d313c7d19c932bb13b7d067416')) <> 9 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Migration ledger differs from approved 0000-0008';
  END IF;
  IF (SELECT COUNT(*) FROM information_schema.TABLES
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' AND TABLE_NAME <> '__drizzle_migrations'
          AND ENGINE='InnoDB' AND TABLE_COLLATION LIKE 'utf8mb4%') <> 48
      OR (SELECT COUNT(*) FROM information_schema.TABLES
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' AND TABLE_NAME <> '__drizzle_migrations') <> 48
      OR (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_TYPE='FOREIGN KEY') <> 87
      OR (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_TYPE='CHECK') <> 99 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Schema differs from the 0008 baseline';
  END IF;

  -- Exact integrated 0009 DDL (excluding Drizzle separator comments).
  ALTER TABLE `stores` ADD `public_region` varchar(120);
  ALTER TABLE `stores` ADD `public_address` text;
  ALTER TABLE `stores` ADD `website_url` varchar(500);
  ALTER TABLE `stores` ADD `working_hours` text;
  ALTER TABLE `stores` ADD `store_social_links_json` json;
  ALTER TABLE `stores` ADD `public_visibility_json` json;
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

  CREATE TABLE `wishlist_items` (
    `id` varchar(36) NOT NULL,
    `user_id` varchar(36) NOT NULL,
    `product_id` varchar(36) NOT NULL,
    `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT `wishlist_items_id` PRIMARY KEY(`id`),
    CONSTRAINT `wishlist_user_product_uq` UNIQUE(`user_id`,`product_id`)
  ) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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

  CREATE TABLE `platform_visibility_settings` (
    `id` int NOT NULL DEFAULT 1,
    `policy_json` json NOT NULL,
    `updated_by_user_id` varchar(36),
    `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT `platform_visibility_settings_id` PRIMARY KEY(`id`),
    CONSTRAINT `vis_settings_singleton` CHECK(`platform_visibility_settings`.`id` = 1)
  ) ENGINE=InnoDB DEFAULT CHARACTER SET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

  ALTER TABLE `reviews` ADD CONSTRAINT `reviews_prod_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;
  ALTER TABLE `reviews` ADD CONSTRAINT `reviews_store_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;
  ALTER TABLE `reviews` ADD CONSTRAINT `reviews_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;
  ALTER TABLE `reviews` ADD CONSTRAINT `reviews_mod_by_fk` FOREIGN KEY (`moderated_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;
  ALTER TABLE `review_reports` ADD CONSTRAINT `rev_rep_review_fk` FOREIGN KEY (`review_id`) REFERENCES `reviews`(`id`) ON DELETE cascade ON UPDATE no action;
  ALTER TABLE `review_reports` ADD CONSTRAINT `rev_rep_user_fk` FOREIGN KEY (`reporter_user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;
  ALTER TABLE `review_reports` ADD CONSTRAINT `rev_rep_admin_fk` FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;
  ALTER TABLE `wishlist_items` ADD CONSTRAINT `wishlist_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;
  ALTER TABLE `wishlist_items` ADD CONSTRAINT `wishlist_product_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;
  ALTER TABLE `platform_policies` ADD CONSTRAINT `plat_pol_upd_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;
  ALTER TABLE `faq_items` ADD CONSTRAINT `faq_upd_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;
  ALTER TABLE `platform_visibility_settings` ADD CONSTRAINT `vis_set_upd_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;
  CREATE INDEX `reviews_prod_status_idx` ON `reviews` (`product_id`,`moderation_status`,`created_at`);
  CREATE INDEX `reviews_store_status_idx` ON `reviews` (`store_id`,`moderation_status`,`created_at`);
  CREATE INDEX `review_reports_status_idx` ON `review_reports` (`status`,`created_at`);
  CREATE INDEX `wishlist_user_date_idx` ON `wishlist_items` (`user_id`,`created_at`);
  CREATE INDEX `plat_pol_sort_idx` ON `platform_policies` (`is_published`,`sort_order`);
  CREATE INDEX `faq_pub_sort_idx` ON `faq_items` (`is_published`,`audience`,`sort_order`);

  IF (SELECT COUNT(*) FROM information_schema.TABLES
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' AND TABLE_NAME <> '__drizzle_migrations'
          AND ENGINE='InnoDB' AND TABLE_COLLATION LIKE 'utf8mb4%') <> 54
      OR (SELECT COUNT(*) FROM information_schema.TABLES
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' AND TABLE_NAME <> '__drizzle_migrations') <> 54
      OR (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_TYPE='FOREIGN KEY') <> 99
      OR (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_TYPE='CHECK') <> 110 OR (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('reviews', 'review_reports', 'wishlist_items', 'platform_policies', 'faq_items', 'platform_visibility_settings')) <> 6 OR (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stores' AND COLUMN_NAME IN ('public_region', 'public_address', 'website_url', 'working_hours', 'store_social_links_json', 'public_visibility_json')) <> 6
      OR (SELECT COUNT(DISTINCT TABLE_NAME, INDEX_NAME) FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME <> '__drizzle_migrations') <> 192 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Final schema differs from 0009; ledger not written';
  END IF;

  START TRANSACTION;
  INSERT INTO __drizzle_migrations (`hash`, `created_at`) VALUES ('1980ae69f11bc3bd83f3a9075ef1bdfff0082d4f12b51354772706ce44b0ea13', 1796380000000);
  IF ROW_COUNT() <> 1 OR (SELECT COUNT(*) FROM __drizzle_migrations) <> 10 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Ledger write failed';
  END IF;
  COMMIT;
  DO RELEASE_LOCK('marketplace:0009:phpmyadmin');
END$$
DELIMITER ;

SELECT COUNT(*) AS migration_rows FROM __drizzle_migrations;
SELECT `hash`,created_at FROM __drizzle_migrations WHERE created_at=1796380000000;
