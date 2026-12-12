CREATE TABLE `ticket` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`number` integer NOT NULL,
	`channel_id` text,
	`owner_id` text NOT NULL,
	`category_id` integer NOT NULL,
	`claimed_by` text,
	`status` text DEFAULT 'open' NOT NULL,
	`closing_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ticket_guild_number_idx` ON `ticket` (`guild_id`,`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `ticket_channel_idx` ON `ticket` (`channel_id`);--> statement-breakpoint
CREATE INDEX `ticket_guild_owner_status_idx` ON `ticket` (`guild_id`,`owner_id`,`status`);--> statement-breakpoint
CREATE TABLE `ticket_category` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`name` text NOT NULL,
	`parent_id` text,
	`staff_role_ids` text DEFAULT '[]' NOT NULL,
	`welcome_message` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ticket_category_guild_idx` ON `ticket_category` (`guild_id`);--> statement-breakpoint
CREATE TABLE `ticket_config` (
	`guild_id` text PRIMARY KEY NOT NULL,
	`transcript_channel_id` text,
	`counter` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ticket_panel` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`message_id` text NOT NULL,
	`title` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ticket_panel_message_idx` ON `ticket_panel` (`message_id`);