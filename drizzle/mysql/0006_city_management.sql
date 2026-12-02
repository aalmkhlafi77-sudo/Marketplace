ALTER TABLE `cities`
  ADD `normalized_name` varchar(191) GENERATED ALWAYS AS (lower(trim(regexp_replace(`name`, '[[:space:]]+', ' ')))) STORED,
  ADD `is_active` boolean DEFAULT true NOT NULL,
  ADD CONSTRAINT `cities_normalized_name_unique` UNIQUE(`normalized_name`);
