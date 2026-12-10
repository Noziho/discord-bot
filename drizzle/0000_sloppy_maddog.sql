CREATE TABLE `guild_config` (
	`guild_id` text PRIMARY KEY NOT NULL,
	`log_channel_id` text,
	`mod_log_channel_id` text,
	`report_channel_id` text,
	`mod_role_ids` text DEFAULT '[]' NOT NULL,
	`admin_role_ids` text DEFAULT '[]' NOT NULL,
	`dm_on_sanction` integer DEFAULT true NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mod_case` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`case_number` integer NOT NULL,
	`type` text NOT NULL,
	`target_id` text,
	`moderator_id` text NOT NULL,
	`reason` text,
	`duration_seconds` integer,
	`created_at` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mod_case_guild_case_idx` ON `mod_case` (`guild_id`,`case_number`);--> statement-breakpoint
CREATE TABLE `scheduled_task` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`type` text NOT NULL,
	`guild_id` text NOT NULL,
	`run_at` integer NOT NULL,
	`payload` text NOT NULL,
	`done` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `scheduled_task_done_run_at_idx` ON `scheduled_task` (`done`,`run_at`);