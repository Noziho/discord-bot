import {
	ChannelType,
	type ChatInputCommandInteraction,
	EmbedBuilder,
	type Guild,
	type GuildBasedChannel,
	type GuildTextBasedChannel,
	InteractionContextType,
	MessageFlags,
	PermissionFlagsBits,
	type Role,
	SlashCommandBuilder,
	type SlashCommandSubcommandBuilder,
} from 'discord.js';
import { mapApiError } from '../../core/api-errors.js';
import { COLORS, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext, SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { truncate } from '../../core/text.js';
import { addMember, askClose, removeMember, renameTicket } from './actions.js';
import { panelMessage, refreshPanels } from './open.js';
import {
	addCategory,
	addPanel,
	findCategory,
	getTicketConfig,
	listCategories,
	listPanels,
	removeCategory,
	setTranscriptChannel,
	updateCategory,
} from './store.js';

const CANNOT_SEND = "I can't send messages in that channel.";
const CANNOT_TRANSCRIBE =
	"I can't send transcripts in that channel. I need to view it, send messages and attach files.";
const UNKNOWN_CATEGORY = 'No ticket category with that name.';
const STAFF_ROLE_OPTIONS = ['staff_role', 'staff_role_2', 'staff_role_3'];

function requireGuild(i: { guild: Guild | null }): Guild {
	if (!i.guild) throw new UserError('This command only works in a server.');
	return i.guild;
}

async function getTextChannel(
	guild: Guild,
	channelId: string,
): Promise<GuildTextBasedChannel> {
	let channel: GuildBasedChannel | null;
	try {
		channel = await guild.channels.fetch(channelId);
	} catch (err) {
		return mapApiError(err);
	}
	if (!channel?.isTextBased()) throw new UserError('Channel not found.');
	return channel as GuildTextBasedChannel;
}

async function assertBotCan(
	guild: Guild,
	channel: GuildTextBasedChannel,
	flags: bigint[],
	message: string,
): Promise<void> {
	const me = guild.members.me ?? (await guild.members.fetchMe());
	const perms = channel.permissionsFor(me);
	if (!perms || !flags.every((f) => perms.has(f))) {
		throw new UserError(message);
	}
}

async function reply(
	i: ChatInputCommandInteraction,
	description: string,
): Promise<void> {
	const payload = {
		embeds: [successEmbed(description)],
		allowedMentions: { parse: [] as never[] },
	};
	if (i.deferred) await i.editReply(payload);
	else await i.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

/** Collects the distinct staff roles given; refuses @everyone. */
function readStaffRoles(
	i: ChatInputCommandInteraction,
	guild: Guild,
): string[] {
	const ids: string[] = [];
	for (const name of STAFF_ROLE_OPTIONS) {
		const role = i.options.getRole(name) as Role | null;
		if (!role) continue;
		if (role.id === guild.id) {
			throw new UserError('Pick real staff roles, not @everyone.');
		}
		if (!ids.includes(role.id)) ids.push(role.id);
	}
	return ids;
}

async function panelCreate(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const picked = i.options.getChannel('channel', true, [
		ChannelType.GuildText,
		ChannelType.GuildAnnouncement,
	]);
	const title = i.options.getString('title') ?? 'Support';
	const categories = listCategories(ctx.db, guild.id);
	if (categories.length === 0) {
		throw new UserError('Add a category first with /tickets category add.');
	}
	const channel = await getTextChannel(guild, picked.id);
	await assertBotCan(
		guild,
		channel,
		[
			PermissionFlagsBits.ViewChannel,
			PermissionFlagsBits.SendMessages,
			PermissionFlagsBits.EmbedLinks,
		],
		CANNOT_SEND,
	);
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	let sent: Awaited<ReturnType<GuildTextBasedChannel['send']>>;
	try {
		sent = await channel.send({
			...panelMessage(title, categories),
			allowedMentions: { parse: [] },
		});
	} catch (err) {
		return mapApiError(err);
	}
	try {
		addPanel(ctx.db, {
			guildId: guild.id,
			channelId: channel.id,
			messageId: sent.id,
			title,
		});
	} catch (err) {
		await sent.delete().catch(() => undefined);
		throw err;
	}
	await reply(i, `Ticket panel created in <#${channel.id}>.`);
}

async function categoryAdd(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const name = i.options.getString('name', true);
	const staffRoleIds = readStaffRoles(i, guild);
	const parent = i.options.getChannel('parent', false, [
		ChannelType.GuildCategory,
	]);
	const welcomeMessage = i.options.getString('message');
	const me = guild.members.me ?? (await guild.members.fetchMe());
	if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) {
		throw new UserError('I need the Manage Channels permission.');
	}
	const category = addCategory(ctx.db, {
		guildId: guild.id,
		name,
		parentId: parent?.id ?? null,
		staffRoleIds,
		welcomeMessage,
	});
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	await refreshPanels(ctx, guild);
	await reply(i, `Ticket category **${truncate(category.name, 50)}** added.`);
}

async function categoryEdit(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const current = findCategory(
		ctx.db,
		guild.id,
		i.options.getString('category', true),
	);
	if (!current) throw new UserError(UNKNOWN_CATEGORY);
	const staffRoleIds = readStaffRoles(i, guild);
	const parent = i.options.getChannel('parent', false, [
		ChannelType.GuildCategory,
	]);
	const patch: Parameters<typeof updateCategory>[3] = {};
	const name = i.options.getString('name');
	if (name !== null) patch.name = name;
	if (staffRoleIds.length > 0) patch.staffRoleIds = staffRoleIds;
	if (parent) patch.parentId = parent.id;
	const message = i.options.getString('message');
	if (message !== null) patch.welcomeMessage = message;
	const updated = updateCategory(ctx.db, guild.id, current.id, patch);
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	await refreshPanels(ctx, guild);
	await reply(i, `Ticket category **${truncate(updated.name, 50)}** updated.`);
}

async function categoryRemove(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const current = findCategory(
		ctx.db,
		guild.id,
		i.options.getString('category', true),
	);
	if (!current) throw new UserError(UNKNOWN_CATEGORY);
	removeCategory(ctx.db, guild.id, current.id);
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	await refreshPanels(ctx, guild);
	await reply(
		i,
		`Ticket category **${truncate(current.name, 50)}** removed. Tickets already open stay open.`,
	);
}

async function transcripts(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const picked = i.options.getChannel('channel', true, [ChannelType.GuildText]);
	const channel = await getTextChannel(guild, picked.id);
	await assertBotCan(
		guild,
		channel,
		[
			PermissionFlagsBits.ViewChannel,
			PermissionFlagsBits.SendMessages,
			PermissionFlagsBits.AttachFiles,
		],
		CANNOT_TRANSCRIBE,
	);
	setTranscriptChannel(ctx.db, guild.id, channel.id);
	await reply(i, `Transcripts will be sent to <#${channel.id}>.`);
}

async function settings(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const cfg = getTicketConfig(ctx.db, guild.id);
	const categories = listCategories(ctx.db, guild.id);
	const lines = categories.map((c) => {
		const parent = c.parentId ? `<#${c.parentId}>` : 'none';
		const roles =
			c.staffRoleIds.length > 0
				? c.staffRoleIds.map((r) => `<@&${r}>`).join(' ')
				: 'none';
		return `**${truncate(c.name, 50)}** - category: ${parent}, staff: ${roles}`;
	});
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle('Ticket settings')
		.addFields(
			{
				name: 'Transcripts channel',
				value: cfg.transcriptChannelId
					? `<#${cfg.transcriptChannelId}>`
					: 'not set',
			},
			{
				name: 'Categories',
				value: truncate(lines.join('\n') || 'none', 1024),
			},
			{
				name: 'Panels',
				value: String(listPanels(ctx.db, guild.id).length),
			},
		);
	await i.reply({
		embeds: [embed],
		flags: MessageFlags.Ephemeral,
		allowedMentions: { parse: [] },
	});
}

function addStaffRoleOptions(
	s: SlashCommandSubcommandBuilder,
	required: boolean,
) {
	STAFF_ROLE_OPTIONS.forEach((name, index) => {
		s.addRoleOption((o) =>
			o
				.setName(name)
				.setDescription(index === 0 ? 'Staff role' : 'Another staff role')
				.setRequired(required && index === 0),
		);
	});
	return s;
}

export const ticketsCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('tickets')
		.setDescription('Configure the ticket system')
		.setContexts(InteractionContextType.Guild)
		.addSubcommandGroup((g) =>
			g
				.setName('panel')
				.setDescription('Ticket panels')
				.addSubcommand((s) =>
					s
						.setName('create')
						.setDescription('Post a ticket panel')
						.addChannelOption((o) =>
							o
								.setName('channel')
								.setDescription('Where to post the panel')
								.addChannelTypes(
									ChannelType.GuildText,
									ChannelType.GuildAnnouncement,
								)
								.setRequired(true),
						)
						.addStringOption((o) =>
							o
								.setName('title')
								.setDescription('Panel title (default: Support)')
								.setMinLength(1)
								.setMaxLength(100),
						),
				),
		)
		.addSubcommandGroup((g) =>
			g
				.setName('category')
				.setDescription('Ticket categories')
				.addSubcommand((s) =>
					addStaffRoleOptions(
						s
							.setName('add')
							.setDescription('Add a ticket category')
							.addStringOption((o) =>
								o
									.setName('name')
									.setDescription('Category name')
									.setMinLength(1)
									.setMaxLength(50)
									.setRequired(true),
							),
						true,
					)
						.addChannelOption((o) =>
							o
								.setName('parent')
								.setDescription('Discord category for the ticket channels')
								.addChannelTypes(ChannelType.GuildCategory),
						)
						.addStringOption((o) =>
							o
								.setName('message')
								.setDescription('Welcome message ({user} mentions the member)')
								.setMinLength(1)
								.setMaxLength(1000),
						),
				)
				.addSubcommand((s) =>
					addStaffRoleOptions(
						s
							.setName('edit')
							.setDescription('Edit a ticket category')
							.addStringOption((o) =>
								o
									.setName('category')
									.setDescription('Name of the category')
									.setRequired(true),
							)
							.addStringOption((o) =>
								o
									.setName('name')
									.setDescription('New name')
									.setMinLength(1)
									.setMaxLength(50),
							),
						false,
					)
						.addChannelOption((o) =>
							o
								.setName('parent')
								.setDescription('Discord category for the ticket channels')
								.addChannelTypes(ChannelType.GuildCategory),
						)
						.addStringOption((o) =>
							o
								.setName('message')
								.setDescription('Welcome message ({user} mentions the member)')
								.setMinLength(1)
								.setMaxLength(1000),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('remove')
						.setDescription('Remove a ticket category')
						.addStringOption((o) =>
							o
								.setName('category')
								.setDescription('Name of the category')
								.setRequired(true),
						),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('transcripts')
				.setDescription('Set the channel that receives transcripts')
				.addChannelOption((o) =>
					o
						.setName('channel')
						.setDescription('Transcripts channel')
						.addChannelTypes(ChannelType.GuildText)
						.setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s.setName('settings').setDescription('Show the ticket settings'),
		),
	access: COMMAND_ACCESS.tickets as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		const group = i.options.getSubcommandGroup(false);
		const sub = i.options.getSubcommand();
		if (group === 'panel' && sub === 'create') await panelCreate(i, ctx, guild);
		else if (group === 'category') {
			if (sub === 'add') await categoryAdd(i, ctx, guild);
			else if (sub === 'edit') await categoryEdit(i, ctx, guild);
			else if (sub === 'remove') await categoryRemove(i, ctx, guild);
		} else if (sub === 'transcripts') await transcripts(i, ctx, guild);
		else if (sub === 'settings') await settings(i, ctx, guild);
	},
};

export const ticketCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('ticket')
		.setDescription('Manage the ticket you are in')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s
				.setName('add')
				.setDescription('Add a member to this ticket')
				.addUserOption((o) =>
					o.setName('member').setDescription('Member to add').setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('remove')
				.setDescription('Remove a member from this ticket')
				.addUserOption((o) =>
					o
						.setName('member')
						.setDescription('Member to remove')
						.setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('rename')
				.setDescription('Rename this ticket')
				.addStringOption((o) =>
					o
						.setName('name')
						.setDescription('New channel name')
						.setMinLength(1)
						.setMaxLength(90)
						.setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s.setName('close').setDescription('Close this ticket'),
		),
	access: COMMAND_ACCESS.ticket as { level: 'everyone' },
	async execute(i, ctx) {
		const sub = i.options.getSubcommand();
		if (sub === 'add') await addMember(i, ctx);
		else if (sub === 'remove') await removeMember(i, ctx);
		else if (sub === 'rename') await renameTicket(i, ctx);
		else if (sub === 'close') await askClose(i, ctx);
	},
};
