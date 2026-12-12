CREATE TABLE `autoresponse` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`trigger` text NOT NULL,
	`mode` text NOT NULL,
	`response` text,
	`reaction` text
);
--> statement-breakpoint
CREATE INDEX `autoresponse_guild_idx` ON `autoresponse` (`guild_id`);