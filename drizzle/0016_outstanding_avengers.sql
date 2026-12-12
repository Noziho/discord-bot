CREATE TABLE `automation` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`name` text NOT NULL,
	`trigger` text NOT NULL,
	`trigger_role_id` text,
	`enabled` integer DEFAULT false NOT NULL,
	`conditions` text DEFAULT '[]' NOT NULL,
	`actions` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `automation_guild_name_idx` ON `automation` (`guild_id`,`name`);