CREATE TABLE `application` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`name` text NOT NULL,
	`channel_id` text NOT NULL,
	`role_id` text,
	`questions` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `application_guild_idx` ON `application` (`guild_id`);--> statement-breakpoint
CREATE TABLE `application_submission` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`application_id` integer NOT NULL,
	`user_id` text NOT NULL,
	`answers` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`channel_id` text,
	`message_id` text,
	`decided_by` text,
	`reason` text,
	`decided_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `application_submission_message_idx` ON `application_submission` (`message_id`);--> statement-breakpoint
CREATE INDEX `application_submission_guild_user_status_idx` ON `application_submission` (`guild_id`,`user_id`,`status`);