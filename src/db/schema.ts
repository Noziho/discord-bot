import {
	index,
	integer,
	primaryKey,
	real,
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

export const rolePanelTypes = ['buttons', 'menu'] as const;
export const rolePanelModes = ['normal', 'unique', 'add_only'] as const;

export const rolePanel = sqliteTable(
	'role_panel',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		channelId: text('channel_id').notNull(),
		messageId: text('message_id').notNull(),
		title: text('title').notNull(),
		type: text('type', { enum: rolePanelTypes }).notNull(),
		mode: text('mode', { enum: rolePanelModes }).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [uniqueIndex('role_panel_message_idx').on(t.messageId)],
);

export const rolePanelEntry = sqliteTable(
	'role_panel_entry',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		panelId: integer('panel_id').notNull(),
		roleId: text('role_id').notNull(),
		emoji: text('emoji'),
		label: text('label'),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [
		uniqueIndex('role_panel_entry_panel_role_idx').on(t.panelId, t.roleId),
	],
);

export const reactionRole = sqliteTable(
	'reaction_role',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		channelId: text('channel_id').notNull(),
		messageId: text('message_id').notNull(),
		emojiKey: text('emoji_key').notNull(),
		emoji: text('emoji').notNull(),
		roleId: text('role_id').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [
		uniqueIndex('reaction_role_message_emoji_idx').on(t.messageId, t.emojiKey),
	],
);

export const colorRole = sqliteTable(
	'color_role',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		name: text('name').notNull(),
		color: integer('color').notNull(),
		roleId: text('role_id').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [index('color_role_guild_idx').on(t.guildId)],
);

export const levelMember = sqliteTable(
	'level_member',
	{
		guildId: text('guild_id').notNull(),
		userId: text('user_id').notNull(),
		xp: integer('xp').notNull().default(0),
	},
	(t) => [
		primaryKey({ columns: [t.guildId, t.userId] }),
		index('level_member_guild_xp_idx').on(t.guildId, t.xp),
	],
);

export const levelAnnounceModes = ['same', 'channel', 'off'] as const;
export const levelRewardModes = ['stack', 'replace'] as const;

export const levelConfig = sqliteTable('level_config', {
	guildId: text('guild_id').primaryKey(),
	announceMode: text('announce_mode', { enum: levelAnnounceModes })
		.notNull()
		.default('same'),
	announceChannelId: text('announce_channel_id'),
	announceMessage: text('announce_message'),
	rewardMode: text('reward_mode', { enum: levelRewardModes })
		.notNull()
		.default('stack'),
	excludedChannelIds: text('excluded_channel_ids').notNull().default('[]'),
	excludedRoleIds: text('excluded_role_ids').notNull().default('[]'),
	updatedAt: integer('updated_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date()),
});

export const levelReward = sqliteTable(
	'level_reward',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		level: integer('level').notNull(),
		roleId: text('role_id').notNull(),
	},
	(t) => [uniqueIndex('level_reward_guild_role_idx').on(t.guildId, t.roleId)],
);

export const levelMultiplier = sqliteTable(
	'level_multiplier',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		roleId: text('role_id').notNull(),
		value: real('value').notNull(),
	},
	(t) => [
		uniqueIndex('level_multiplier_guild_role_idx').on(t.guildId, t.roleId),
	],
);

export const ticketConfig = sqliteTable('ticket_config', {
	guildId: text('guild_id').primaryKey(),
	transcriptChannelId: text('transcript_channel_id'),
	counter: integer('counter').notNull().default(0),
});

export const ticketCategory = sqliteTable(
	'ticket_category',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		name: text('name').notNull(),
		parentId: text('parent_id'),
		staffRoleIds: text('staff_role_ids').notNull().default('[]'),
		welcomeMessage: text('welcome_message'),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [index('ticket_category_guild_idx').on(t.guildId)],
);

export const ticketPanel = sqliteTable(
	'ticket_panel',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		channelId: text('channel_id').notNull(),
		messageId: text('message_id').notNull(),
		title: text('title').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [uniqueIndex('ticket_panel_message_idx').on(t.messageId)],
);

export const ticketStatuses = ['open', 'closing', 'closed'] as const;

export const ticket = sqliteTable(
	'ticket',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		number: integer('number').notNull(),
		channelId: text('channel_id'),
		ownerId: text('owner_id').notNull(),
		categoryId: integer('category_id').notNull(),
		claimedBy: text('claimed_by'),
		ownerTag: text('owner_tag'),
		reason: text('reason'),
		status: text('status', { enum: ticketStatuses }).notNull().default('open'),
		closingAt: integer('closing_at', { mode: 'timestamp' }),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [
		uniqueIndex('ticket_guild_number_idx').on(t.guildId, t.number),
		uniqueIndex('ticket_channel_idx').on(t.channelId),
		index('ticket_guild_owner_status_idx').on(t.guildId, t.ownerId, t.status),
	],
);

export const application = sqliteTable(
	'application',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		name: text('name').notNull(),
		channelId: text('channel_id').notNull(),
		roleId: text('role_id'),
		questions: text('questions').notNull().default('[]'),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [index('application_guild_idx').on(t.guildId)],
);

export const applicationStatuses = [
	'pending',
	'accepted',
	'rejected',
	'cancelled',
] as const;

export const applicationSubmission = sqliteTable(
	'application_submission',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		applicationId: integer('application_id').notNull(),
		userId: text('user_id').notNull(),
		answers: text('answers').notNull(),
		status: text('status', { enum: applicationStatuses })
			.notNull()
			.default('pending'),
		channelId: text('channel_id'),
		messageId: text('message_id'),
		decidedBy: text('decided_by'),
		reason: text('reason'),
		decidedAt: integer('decided_at', { mode: 'timestamp' }),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [
		uniqueIndex('application_submission_message_idx').on(t.messageId),
		index('application_submission_channel_idx').on(t.channelId),
		index('application_submission_guild_user_status_idx').on(
			t.guildId,
			t.userId,
			t.status,
		),
	],
);

export const giveawayStatuses = ['open', 'ended', 'cancelled'] as const;

export const giveaway = sqliteTable(
	'giveaway',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		channelId: text('channel_id').notNull(),
		messageId: text('message_id'),
		hostId: text('host_id').notNull(),
		prize: text('prize').notNull(),
		winnerCount: integer('winner_count').notNull(),
		endsAt: integer('ends_at', { mode: 'timestamp' }).notNull(),
		requiredRoleId: text('required_role_id'),
		requiredLevel: integer('required_level'),
		status: text('status', { enum: giveawayStatuses })
			.notNull()
			.default('open'),
		taskId: integer('task_id'),
		winnerIds: text('winner_ids').notNull().default('[]'),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [
		index('giveaway_guild_status_idx').on(t.guildId, t.status),
		uniqueIndex('giveaway_message_idx').on(t.messageId),
		index('giveaway_channel_idx').on(t.channelId),
	],
);

export const giveawayEntry = sqliteTable(
	'giveaway_entry',
	{
		giveawayId: integer('giveaway_id').notNull(),
		userId: text('user_id').notNull(),
	},
	(t) => [primaryKey({ columns: [t.giveawayId, t.userId] })],
);

export const automodFilters = [
	'words',
	'invites',
	'links',
	'spam',
	'mentions',
	'caps',
	'repeat',
] as const;
export type AutomodFilter = (typeof automodFilters)[number];

export const automodActions = ['delete', 'warn', 'timeout'] as const;
export type AutomodAction = (typeof automodActions)[number];

export const automodConfig = sqliteTable('automod_config', {
	guildId: text('guild_id').primaryKey(),
	words: text('words').notNull().default('[]'),
	allowedDomains: text('allowed_domains').notNull().default('[]'),
	exemptRoleIds: text('exempt_role_ids').notNull().default('[]'),
	exemptChannelIds: text('exempt_channel_ids').notNull().default('[]'),
});

export const automodRule = sqliteTable(
	'automod_rule',
	{
		guildId: text('guild_id').notNull(),
		filter: text('filter', { enum: automodFilters }).notNull(),
		enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
		action: text('action', { enum: automodActions })
			.notNull()
			.default('delete'),
		timeoutSeconds: integer('timeout_seconds').notNull().default(600),
	},
	(t) => [primaryKey({ columns: [t.guildId, t.filter] })],
);

export const raidActions = ['timeout', 'kick'] as const;
export type RaidAction = (typeof raidActions)[number];

export const protectionConfig = sqliteTable('protection_config', {
	guildId: text('guild_id').primaryKey(),
	antiraidEnabled: integer('antiraid_enabled', { mode: 'boolean' })
		.notNull()
		.default(false),
	raidAction: text('raid_action', { enum: raidActions })
		.notNull()
		.default('timeout'),
	minAccountAgeDays: integer('min_account_age_days').notNull().default(0),
	antinukeEnabled: integer('antinuke_enabled', { mode: 'boolean' })
		.notNull()
		.default(false),
	botblockEnabled: integer('botblock_enabled', { mode: 'boolean' })
		.notNull()
		.default(false),
	trustedIds: text('trusted_ids').notNull().default('[]'),
});

export const backup = sqliteTable(
	'backup',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
		auto: integer('auto', { mode: 'boolean' }).notNull(),
		data: text('data').notNull(),
		roleCount: integer('role_count').notNull(),
		channelCount: integer('channel_count').notNull(),
		emojiCount: integer('emoji_count').notNull(),
		stickerCount: integer('sticker_count').notNull(),
		missingAssets: integer('missing_assets').notNull().default(0),
	},
	(t) => [index('backup_guild_created_idx').on(t.guildId, t.createdAt)],
);

export const backupConfig = sqliteTable('backup_config', {
	guildId: text('guild_id').primaryKey(),
	intervalHours: integer('interval_hours').notNull().default(0),
	taskId: integer('task_id'),
});

export const voiceHub = sqliteTable('voice_hub', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	guildId: text('guild_id').notNull(),
	channelId: text('channel_id').notNull().unique(),
});

export const voiceTemp = sqliteTable(
	'voice_temp',
	{
		channelId: text('channel_id').primaryKey(),
		guildId: text('guild_id').notNull(),
		ownerId: text('owner_id').notNull(),
		createdAt: integer('created_at', { mode: 'timestamp' })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(t) => [index('voice_temp_guild_owner_idx').on(t.guildId, t.ownerId)],
);

export const counterTypes = [
	'members',
	'humans',
	'bots',
	'voice',
	'boosts',
] as const;
export type CounterType = (typeof counterTypes)[number];

export const voiceCounter = sqliteTable('voice_counter', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	guildId: text('guild_id').notNull(),
	channelId: text('channel_id').notNull().unique(),
	type: text('type', { enum: counterTypes }).notNull(),
});

export const autoresponseModes = ['contains', 'exact', 'starts-with'] as const;

export const autoresponse = sqliteTable(
	'autoresponse',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		trigger: text('trigger').notNull(),
		mode: text('mode', { enum: autoresponseModes }).notNull(),
		response: text('response'),
		reaction: text('reaction'),
	},
	(t) => [index('autoresponse_guild_idx').on(t.guildId)],
);

export const automationTriggers = [
	'message',
	'reaction',
	'role-added',
	'role-removed',
	'voice-join',
	'voice-leave',
	'member-join',
] as const;
export type AutomationTrigger = (typeof automationTriggers)[number];

export const automation = sqliteTable(
	'automation',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		guildId: text('guild_id').notNull(),
		name: text('name').notNull(),
		trigger: text('trigger', { enum: automationTriggers }).notNull(),
		triggerRoleId: text('trigger_role_id'),
		enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
		conditions: text('conditions').notNull().default('[]'),
		actions: text('actions').notNull().default('[]'),
	},
	(t) => [uniqueIndex('automation_guild_name_idx').on(t.guildId, t.name)],
);

export const statsDaily = sqliteTable(
	'stats_daily',
	{
		guildId: text('guild_id').notNull(),
		day: text('day').notNull(),
		joins: integer('joins').notNull().default(0),
		leaves: integer('leaves').notNull().default(0),
		messages: integer('messages').notNull().default(0),
		voiceMinutes: integer('voice_minutes').notNull().default(0),
	},
	(t) => [primaryKey({ columns: [t.guildId, t.day] })],
);

export const statsMemberDaily = sqliteTable(
	'stats_member_daily',
	{
		guildId: text('guild_id').notNull(),
		userId: text('user_id').notNull(),
		day: text('day').notNull(),
		messages: integer('messages').notNull().default(0),
		voiceMinutes: integer('voice_minutes').notNull().default(0),
	},
	(t) => [primaryKey({ columns: [t.guildId, t.userId, t.day] })],
);
