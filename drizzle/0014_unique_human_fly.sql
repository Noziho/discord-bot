CREATE TABLE `voice_counter` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`type` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `voice_counter_channel_id_unique` ON `voice_counter` (`channel_id`);--> statement-breakpoint
CREATE TABLE `voice_hub` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`channel_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `voice_hub_channel_id_unique` ON `voice_hub` (`channel_id`);--> statement-breakpoint
CREATE TABLE `voice_temp` (
	`channel_id` text PRIMARY KEY NOT NULL,
	`guild_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `voice_temp_guild_owner_idx` ON `voice_temp` (`guild_id`,`owner_id`);