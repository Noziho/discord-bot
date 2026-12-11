CREATE TABLE `color_role` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`name` text NOT NULL,
	`color` integer NOT NULL,
	`role_id` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `color_role_guild_idx` ON `color_role` (`guild_id`);--> statement-breakpoint
CREATE TABLE `reaction_role` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`message_id` text NOT NULL,
	`emoji_key` text NOT NULL,
	`emoji` text NOT NULL,
	`role_id` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reaction_role_message_emoji_idx` ON `reaction_role` (`message_id`,`emoji_key`);--> statement-breakpoint
CREATE TABLE `role_panel` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`message_id` text NOT NULL,
	`title` text NOT NULL,
	`type` text NOT NULL,
	`mode` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `role_panel_message_idx` ON `role_panel` (`message_id`);--> statement-breakpoint
CREATE TABLE `role_panel_entry` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`panel_id` integer NOT NULL,
	`role_id` text NOT NULL,
	`emoji` text,
	`label` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `role_panel_entry_panel_role_idx` ON `role_panel_entry` (`panel_id`,`role_id`);