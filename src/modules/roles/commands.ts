import {
	ChannelType,
	type ChatInputCommandInteraction,
	type Guild,
	type GuildBasedChannel,
	type GuildMember,
	type GuildTextBasedChannel,
	InteractionContextType,
	type Message,
	MessageFlags,
	PermissionFlagsBits,
	type Role,
	SlashCommandBuilder,
} from 'discord.js';
import { apiCode, mapApiError } from '../../core/api-errors.js';
import { successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext, SlashCommand } from '../../core/module.js';
import { checkLinkTarget } from '../../core/parse.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { roleProblem } from '../../core/role-safety.js';
import {
	panelComponents,
	panelEmbed,
	parseEmojiInput,
	reactionKey,
} from './panel.js';
import {
	addEntry,
	addReactionRole,
	createPanel,
	deleteEntry,
	getPanelByMessage,
	getReactionRole,
	listEntries,
	type PanelMode,
	type PanelType,
	type RolePanel,
	removeEntry,
	removeReactionRole,
} from './store.js';

const NOT_FOUND = 'Message not found.';
const NO_CHANNEL_ACCESS = "You can't access that channel.";
const INVALID_EMOJI = 'Invalid emoji.';
const NOT_A_PANEL = 'That message is not a role panel.';
const CANNOT_SEND = "I can't send messages in that channel.";
const MISSING_PERMS = "I don't have the permissions I need in that channel.";

const SEND_PERMS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.EmbedLinks,
];
const EDIT_PERMS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.ReadMessageHistory,
	PermissionFlagsBits.EmbedLinks,
];
const REACT_PERMS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.ReadMessageHistory,
	PermissionFlagsBits.AddReactions,
];

export function requireGuild(i: { guild: Guild | null }): Guild {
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
	if (!channel?.isTextBased()) throw new UserError(NOT_FOUND);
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

function assertMemberCanView(
	channel: GuildTextBasedChannel,
	member: GuildMember,
): void {
	const perms = channel.permissionsFor(member);
	if (!perms?.has(PermissionFlagsBits.ViewChannel)) {
		throw new UserError(NO_CHANNEL_ACCESS);
	}
}

async function callerOf(
	i: ChatInputCommandInteraction,
	guild: Guild,
): Promise<GuildMember> {
	return guild.members.fetch(i.user.id);
}

/** Shared checks before a role is attached to a panel or a reaction. */
async function checkRoleForSetup(
	i: ChatInputCommandInteraction,
	guild: Guild,
): Promise<Role> {
	const me = guild.members.me ?? (await guild.members.fetchMe());
	if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
		throw new UserError('I need the Manage Roles permission.');
	}
	const picked = i.options.getRole('role', true);
	const role =
		guild.roles.cache.get(picked.id) ?? (await guild.roles.fetch(picked.id));
	if (!role) throw new UserError("I can't manage this role.");
	const unrestricted = guild.ownerId === i.user.id;
	const caller = unrestricted ? null : await guild.members.fetch(i.user.id);
	const isAdmin =
		caller?.permissions.has(PermissionFlagsBits.Administrator) ?? true;
	const problem = roleProblem(
		{
			id: role.id,
			position: role.position,
			managed: role.managed,
			permissions: role.permissions.bitfield,
		},
		{
			guildId: guild.id,
			botTopPosition: me.roles.highest.position,
			callerTopPosition: caller ? caller.roles.highest.position : null,
			callerPermissions:
				caller && !isAdmin ? caller.permissions.bitfield : null,
		},
	);
	if (problem) throw new UserError(problem);
	return role;
}

function readEmoji(raw: string | null): { key: string; value: string } | null {
	if (raw === null) return null;
	const parsed = parseEmojiInput(raw);
	if (!parsed) throw new UserError(INVALID_EMOJI);
	return parsed;
}

async function fetchMessage(
	channel: GuildTextBasedChannel,
	messageId: string,
): Promise<Message> {
	try {
		return await channel.messages.fetch(messageId);
	} catch (err) {
		return mapApiError(err);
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

/** Re-renders a panel message from the database. */
async function refreshPanel(
	guild: Guild,
	ctx: BotContext,
	panel: RolePanel,
	message: Message,
): Promise<void> {
	const entries = listEntries(ctx.db, panel.id);
	const roleNames = new Map<string, string>();
	for (const [id, role] of guild.roles.cache) roleNames.set(id, role.name);
	let components: ReturnType<typeof panelComponents>;
	try {
		components = panelComponents(panel, entries, roleNames);
	} catch {
		// The builders reject emoji they cannot parse.
		throw new UserError(INVALID_EMOJI);
	}
	try {
		await message.edit({
			embeds: [panelEmbed(panel, entries)],
			components,
			allowedMentions: { parse: [] },
		});
	} catch (err) {
		if (apiCode(err) === 50035) throw new UserError(INVALID_EMOJI);
		return mapApiError(err);
	}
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
	const type = i.options.getString('type', true) as PanelType;
	const mode = i.options.getString('mode', true) as PanelMode;
	const title = i.options.getString('title') ?? 'Choose your roles';
	const channel = await getTextChannel(guild, picked.id);
	assertMemberCanView(channel, await callerOf(i, guild));
	await assertBotCan(guild, channel, SEND_PERMS, CANNOT_SEND);
	const draft = {
		guildId: guild.id,
		channelId: channel.id,
		messageId: '',
		title,
		type,
		mode,
	};
	let sent: Message;
	try {
		sent = await channel.send({
			embeds: [panelEmbed({ ...draft, id: 0 }, [])],
			allowedMentions: { parse: [] },
		});
	} catch (err) {
		return mapApiError(err);
	}
	try {
		createPanel(ctx.db, { ...draft, messageId: sent.id });
	} catch (err) {
		await sent.delete().catch(() => undefined);
		throw err;
	}
	await reply(
		i,
		`Role panel created in <#${channel.id}>. Add roles with /roles panel add.`,
	);
}

async function panelAdd(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const link = checkLinkTarget(
		i.options.getString('message_link', true),
		guild.id,
	);
	const emoji = readEmoji(i.options.getString('emoji'));
	const label = i.options.getString('label');
	const panel = getPanelByMessage(ctx.db, link.messageId);
	if (!panel || panel.guildId !== guild.id) throw new UserError(NOT_A_PANEL);
	const channel = await getTextChannel(guild, link.channelId);
	assertMemberCanView(channel, await callerOf(i, guild));
	await assertBotCan(guild, channel, EDIT_PERMS, MISSING_PERMS);
	const role = await checkRoleForSetup(i, guild);
	const message = await fetchMessage(channel, link.messageId);
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const entry = addEntry(ctx.db, {
		panelId: panel.id,
		roleId: role.id,
		emoji: emoji?.value ?? null,
		label,
	});
	try {
		await refreshPanel(guild, ctx, panel, message);
	} catch (err) {
		deleteEntry(ctx.db, entry.id);
		throw err;
	}
	await reply(i, `Added <@&${role.id}> to the panel.`);
}

async function panelRemove(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const link = checkLinkTarget(
		i.options.getString('message_link', true),
		guild.id,
	);
	const role = i.options.getRole('role', true);
	const panel = getPanelByMessage(ctx.db, link.messageId);
	if (!panel || panel.guildId !== guild.id) throw new UserError(NOT_A_PANEL);
	const channel = await getTextChannel(guild, link.channelId);
	assertMemberCanView(channel, await callerOf(i, guild));
	await assertBotCan(guild, channel, EDIT_PERMS, MISSING_PERMS);
	const message = await fetchMessage(channel, link.messageId);
	if (!removeEntry(ctx.db, panel.id, role.id)) {
		throw new UserError('That role is not on this panel.');
	}
	try {
		await refreshPanel(guild, ctx, panel, message);
	} catch (err) {
		if (!(err instanceof UserError)) throw err;
		await reply(i, "Role removed, but I couldn't update the panel message.");
		return;
	}
	await reply(i, `Removed <@&${role.id}> from the panel.`);
}

async function reactionAdd(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const link = checkLinkTarget(
		i.options.getString('message_link', true),
		guild.id,
	);
	const emoji = readEmoji(i.options.getString('emoji', true));
	if (!emoji) throw new UserError(INVALID_EMOJI);
	const channel = await getTextChannel(guild, link.channelId);
	assertMemberCanView(channel, await callerOf(i, guild));
	await assertBotCan(guild, channel, REACT_PERMS, MISSING_PERMS);
	const role = await checkRoleForSetup(i, guild);
	const message = await fetchMessage(channel, link.messageId);
	const rule = {
		guildId: guild.id,
		channelId: link.channelId,
		messageId: link.messageId,
		roleId: role.id,
	};
	// Insert first so limits and duplicates are refused before reacting.
	addReactionRole(ctx.db, {
		...rule,
		emojiKey: emoji.key,
		emoji: emoji.value,
	});
	let stored = { key: emoji.key, value: emoji.value };
	try {
		const reaction = await message.react(emoji.value);
		// Discord may normalise the emoji (variation selectors): store its key.
		const key = reactionKey(reaction.emoji);
		if (key !== null && key !== emoji.key) {
			const value = reaction.emoji.id
				? emoji.value
				: (reaction.emoji.name ?? emoji.value);
			removeReactionRole(ctx.db, guild.id, link.messageId, emoji.key);
			stored = { key, value };
			addReactionRole(ctx.db, {
				...rule,
				emojiKey: stored.key,
				emoji: stored.value,
			});
		}
	} catch (err) {
		removeReactionRole(ctx.db, guild.id, link.messageId, emoji.key);
		if (err instanceof UserError) throw err;
		const code = apiCode(err);
		if (code === 10014 || code === 50035) throw new UserError(INVALID_EMOJI);
		return mapApiError(err);
	}
	await reply(i, `${stored.value} now gives <@&${role.id}>.`);
}

async function reactionRemove(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const link = checkLinkTarget(
		i.options.getString('message_link', true),
		guild.id,
	);
	const emoji = readEmoji(i.options.getString('emoji', true));
	if (!emoji) throw new UserError(INVALID_EMOJI);
	const channel = await getTextChannel(guild, link.channelId);
	assertMemberCanView(channel, await callerOf(i, guild));
	const rule = getReactionRole(ctx.db, link.messageId, emoji.key);
	const removed =
		rule && rule.guildId === guild.id
			? removeReactionRole(ctx.db, guild.id, link.messageId, emoji.key)
			: null;
	if (!removed) {
		throw new UserError('No reaction role uses that emoji on this message.');
	}
	// Best effort: drop the bot's own reaction; failures are ignored.
	try {
		const message = await channel.messages.fetch(link.messageId);
		const own = message.reactions.cache.find(
			(r) => reactionKey(r.emoji) === emoji.key,
		);
		await own?.users.remove(guild.client.user.id);
	} catch {
		// ignored on purpose
	}
	await reply(i, `${emoji.value} no longer gives <@&${removed.roleId}>.`);
}

export const rolesCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('roles')
		.setDescription('Manage role panels and reaction roles')
		.setContexts(InteractionContextType.Guild)
		.addSubcommandGroup((g) =>
			g
				.setName('panel')
				.setDescription('Role panels with buttons or a menu')
				.addSubcommand((s) =>
					s
						.setName('create')
						.setDescription('Post an empty role panel')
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
								.setName('type')
								.setDescription('Buttons or a select menu')
								.addChoices(
									{ name: 'buttons', value: 'buttons' },
									{ name: 'menu', value: 'menu' },
								)
								.setRequired(true),
						)
						.addStringOption((o) =>
							o
								.setName('mode')
								.setDescription('How clicks change roles')
								.addChoices(
									{ name: 'normal', value: 'normal' },
									{ name: 'unique', value: 'unique' },
									{ name: 'add-only', value: 'add_only' },
								)
								.setRequired(true),
						)
						.addStringOption((o) =>
							o
								.setName('title')
								.setDescription('Panel title')
								.setMaxLength(256),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('add')
						.setDescription('Add a role to a panel')
						.addStringOption((o) =>
							o
								.setName('message_link')
								.setDescription('Link of the panel message')
								.setRequired(true),
						)
						.addRoleOption((o) =>
							o.setName('role').setDescription('The role').setRequired(true),
						)
						.addStringOption((o) =>
							o.setName('emoji').setDescription('Emoji for the option'),
						)
						.addStringOption((o) =>
							o
								.setName('label')
								.setDescription('Text for the option')
								.setMaxLength(80),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('remove')
						.setDescription('Remove a role from a panel')
						.addStringOption((o) =>
							o
								.setName('message_link')
								.setDescription('Link of the panel message')
								.setRequired(true),
						)
						.addRoleOption((o) =>
							o.setName('role').setDescription('The role').setRequired(true),
						),
				),
		)
		.addSubcommandGroup((g) =>
			g
				.setName('reaction')
				.setDescription('Roles given by reacting to a message')
				.addSubcommand((s) =>
					s
						.setName('add')
						.setDescription('Give a role when members react with an emoji')
						.addStringOption((o) =>
							o
								.setName('message_link')
								.setDescription('Link of the message')
								.setRequired(true),
						)
						.addStringOption((o) =>
							o
								.setName('emoji')
								.setDescription('The reaction emoji')
								.setRequired(true),
						)
						.addRoleOption((o) =>
							o.setName('role').setDescription('The role').setRequired(true),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('remove')
						.setDescription('Stop giving a role for an emoji')
						.addStringOption((o) =>
							o
								.setName('message_link')
								.setDescription('Link of the message')
								.setRequired(true),
						)
						.addStringOption((o) =>
							o
								.setName('emoji')
								.setDescription('The reaction emoji')
								.setRequired(true),
						),
				),
		),
	access: COMMAND_ACCESS.roles as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		const group = i.options.getSubcommandGroup(true);
		const sub = i.options.getSubcommand();
		if (group === 'panel') {
			if (sub === 'create') await panelCreate(i, ctx, guild);
			else if (sub === 'add') await panelAdd(i, ctx, guild);
			else if (sub === 'remove') await panelRemove(i, ctx, guild);
		} else if (group === 'reaction') {
			if (sub === 'add') await reactionAdd(i, ctx, guild);
			else if (sub === 'remove') await reactionRemove(i, ctx, guild);
		}
	},
};
