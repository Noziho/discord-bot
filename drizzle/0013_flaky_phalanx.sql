CREATE TABLE `backup` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`auto` integer NOT NULL,
	`data` text NOT NULL,
	`role_count` integer NOT NULL,
	`channel_count` integer NOT NULL,
	`emoji_count` integer NOT NULL,
	`sticker_count` integer NOT NULL,
	`missing_assets` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `backup_guild_created_idx` ON `backup` (`guild_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `backup_config` (
	`guild_id` text PRIMARY KEY NOT NULL,
	`interval_hours` integer DEFAULT 0 NOT NULL,
	`task_id` integer
);
