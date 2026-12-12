CREATE TABLE `automod_config` (
	`guild_id` text PRIMARY KEY NOT NULL,
	`words` text DEFAULT '[]' NOT NULL,
	`allowed_domains` text DEFAULT '[]' NOT NULL,
	`exempt_role_ids` text DEFAULT '[]' NOT NULL,
	`exempt_channel_ids` text DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `automod_rule` (
	`guild_id` text NOT NULL,
	`filter` text NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`action` text DEFAULT 'delete' NOT NULL,
	`timeout_seconds` integer DEFAULT 600 NOT NULL,
	PRIMARY KEY(`guild_id`, `filter`)
);
