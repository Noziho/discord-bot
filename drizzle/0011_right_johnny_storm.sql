CREATE TABLE `protection_config` (
	`guild_id` text PRIMARY KEY NOT NULL,
	`antiraid_enabled` integer DEFAULT false NOT NULL,
	`raid_action` text DEFAULT 'timeout' NOT NULL,
	`min_account_age_days` integer DEFAULT 0 NOT NULL,
	`antinuke_enabled` integer DEFAULT false NOT NULL,
	`botblock_enabled` integer DEFAULT false NOT NULL,
	`trusted_ids` text DEFAULT '[]' NOT NULL
);
