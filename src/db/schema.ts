import {
	index,
	integer,
	sqliteTable,
	text,
	uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const guildConfig = sqliteTable('guild_config', {
	guildId: text('guild_id').primaryKey(),
	logChannelId: text('log_channel_id'),
	modLogChannelId: text('mod_log_channel_id'),
	reportChannelId: text('report_channel_id'),
	modRoleIds: text('mod_role_ids').notNull().default('[]'),
	adminRoleIds: text('admin_role_ids').notNull().default('[]'),
	dmOnSanction: integer('dm_on_sanction', { mode: 'boolean' })
		.notNull()
		.default(true),
	updatedAt: integer('updated_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date()),
});

export const modCaseTypes = [
	'ban',
	'unban',
	'kick',
	'timeout',
	'untimeout',
	'warn',
	'unwarn',
	'clear',
] as const;
export type ModCaseType = (typeof modCaseTypes)[number];

export const modCase = sqliteTable(
	'mod_case',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		caseNumber: integer('case_number').notNull(),
		type: text('type', { enum: modCaseTypes }).notNull(),
		targetId: text('target_id'),
		moderatorId: text('moderator_id').notNull(),
		reason: text('reason'),
		durationSeconds: integer('duration_seconds'),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
		active: integer('active', { mode: 'boolean' }).notNull().default(true),
	},
	(t) => [uniqueIndex('mod_case_guild_case_idx').on(t.guildId, t.caseNumber)],
);

export const scheduledTask = sqliteTable(
	'scheduled_task',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		type: text('type').notNull(),
		guildId: text('guild_id').notNull(),
		runAt: integer('run_at', { mode: 'timestamp' }).notNull(),
		payload: text('payload').notNull(),
		done: integer('done', { mode: 'boolean' }).notNull().default(false),
	},
	(t) => [index('scheduled_task_done_run_at_idx').on(t.done, t.runAt)],
);

export const embedButton = sqliteTable(
	'embed_button',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		channelId: text('channel_id').notNull(),
		messageId: text('message_id').notNull(),
		label: text('label').notNull(),
		response: text('response').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [index('embed_button_message_idx').on(t.messageId)],
);

export const customEmbed = sqliteTable('custom_embed', {
	messageId: text('message_id').primaryKey(),
	guildId: text('guild_id').notNull(),
	channelId: text('channel_id').notNull(),
	createdAt: integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date()),
});

export const greetingConfig = sqliteTable('greeting_config', {
	guildId: text('guild_id').primaryKey(),
	welcomeChannelId: text('welcome_channel_id'),
	welcomeMessage: text('welcome_message'),
	welcomeBackground: text('welcome_background'),
	welcomeDm: text('welcome_dm'),
	welcomeImage: integer('welcome_image', { mode: 'boolean' })
		.notNull()
		.default(true),
	goodbyeChannelId: text('goodbye_channel_id'),
	goodbyeMessage: text('goodbye_message'),
	goodbyeBackground: text('goodbye_background'),
	goodbyeImage: integer('goodbye_image', { mode: 'boolean' })
		.notNull()
		.default(true),
	boostChannelId: text('boost_channel_id'),
	boostMessage: text('boost_message'),
	autoroleIds: text('autorole_ids').notNull().default('[]'),
	updatedAt: integer('updated_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date()),
});
