CREATE TABLE `giveaway` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`message_id` text,
	`host_id` text NOT NULL,
	`prize` text NOT NULL,
	`winner_count` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`required_role_id` text,
	`required_level` integer,
	`status` text DEFAULT 'open' NOT NULL,
	`task_id` integer,
	`winner_ids` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `giveaway_guild_status_idx` ON `giveaway` (`guild_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `giveaway_message_idx` ON `giveaway` (`message_id`);--> statement-breakpoint
CREATE INDEX `giveaway_channel_idx` ON `giveaway` (`channel_id`);--> statement-breakpoint
CREATE TABLE `giveaway_entry` (
	`giveaway_id` integer NOT NULL,
	`user_id` text NOT NULL,
	PRIMARY KEY(`giveaway_id`, `user_id`)
);
