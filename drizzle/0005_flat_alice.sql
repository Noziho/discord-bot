CREATE TABLE `level_config` (
	`guild_id` text PRIMARY KEY NOT NULL,
	`announce_mode` text DEFAULT 'same' NOT NULL,
	`announce_channel_id` text,
	`announce_message` text,
	`reward_mode` text DEFAULT 'stack' NOT NULL,
	`excluded_channel_ids` text DEFAULT '[]' NOT NULL,
	`excluded_role_ids` text DEFAULT '[]' NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `level_member` (
	`guild_id` text NOT NULL,
	`user_id` text NOT NULL,
	`xp` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`guild_id`, `user_id`)
);
--> statement-breakpoint
CREATE INDEX `level_member_guild_xp_idx` ON `level_member` (`guild_id`,`xp`);--> statement-breakpoint
CREATE TABLE `level_multiplier` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`role_id` text NOT NULL,
	`value` real NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `level_multiplier_guild_role_idx` ON `level_multiplier` (`guild_id`,`role_id`);--> statement-breakpoint
CREATE TABLE `level_reward` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`level` integer NOT NULL,
	`role_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `level_reward_guild_role_idx` ON `level_reward` (`guild_id`,`role_id`);