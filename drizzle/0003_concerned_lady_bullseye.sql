CREATE TABLE `greeting_config` (
	`guild_id` text PRIMARY KEY NOT NULL,
	`welcome_channel_id` text,
	`welcome_message` text,
	`welcome_background` text,
	`welcome_dm` text,
	`welcome_image` integer DEFAULT true NOT NULL,
	`goodbye_channel_id` text,
	`goodbye_message` text,
	`goodbye_background` text,
	`goodbye_image` integer DEFAULT true NOT NULL,
	`boost_channel_id` text,
	`boost_message` text,
	`autorole_ids` text DEFAULT '[]' NOT NULL,
	`updated_at` integer NOT NULL
);
