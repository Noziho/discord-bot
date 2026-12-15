import {
	ChannelType,
	type ChatInputCommandInteraction,
	type Guild,
	type GuildMember,
	InteractionContextType,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder,
	type VoiceChannel,
} from 'discord.js';
import { apiCode } from '../../core/api-errors.js';
import { formatDuration } from '../../core/duration.js';
import { successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext, SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS, hasLevel } from '../../core/permissions.js';
import { actorFromInteraction } from '../../core/registry.js';
import { getGuildConfig } from '../../db/guild-config.js';
import { guildFacts } from './counters.js';
import { counterName, countFor, MAX_USER_LIMIT } from './rules.js';
import {
	addCounter,
	addHub,
	type CounterType,
	counterTypes,
	getCounter,
	getTemp,
	isHub,
	removeCounter,
	removeHub,
	setTempOwner,
	tempOwnedBy,
} from './store.js';
import { renameLimiter } from './temp.js';

const NO_PERMISSION = "You don't have permission to use this command.";
const JOIN_FIRST = 'Join your temporary voice channel first.';
const HUB_NAME = '➕ Create a channel';

function requireGuild(i: { guild: Guild | null }): Guild {
	if (!i.guild) throw new UserError('This command only works in a server.');
	return i.guild;
}

function requireAccess(
	key: 'voice hub' | 'voice kick',
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): void {
	const { level, native } = COMMAND_ACCESS[key] as {
		level: 'admin' | 'moderator';
		native: bigint;
	};
	if (
		!hasLevel(
			actorFromInteraction(i),
			getGuildConfig(ctx.db, guild.id),
			level,
			native,
		)
	) {
		throw new UserError(NO_PERMISSION);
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

/** Turns a missing-permission API error into a readable one. */
async function discord<T>(fn: () => Promise<T>): Promise<T> {
	try {
		return await fn();
	} catch (err) {
		if (apiCode(err) === 50013) {
			throw new UserError(
				'I need the Manage Channels, Manage Roles and Move Members permissions.',
			);
		}
		throw err;
	}
}

function requireOwnedTemp(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
): { guild: Guild; member: GuildMember; channel: VoiceChannel } {
	const guild = requireGuild(i);
	const member = i.member as GuildMember | null;
	const channel = member?.voice.channel;
	const row = channel ? getTemp(ctx.db, channel.id) : null;
	if (!member || !channel || !row || channel.type !== ChannelType.GuildVoice) {
		throw new UserError(JOIN_FIRST);
	}
	if (row.ownerId !== i.user.id) {
		throw new UserError('Only the owner of this channel can do this.');
	}
	return { guild, member, channel };
}

async function fetchMember(guild: Guild, id: string): Promise<GuildMember> {
	try {
		return await guild.members.fetch(id);
	} catch {
		throw new UserError('Member not found.');
	}
}

async function hubCreate(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const category = i.options.getChannel('category', true, [
		ChannelType.GuildCategory,
	]);
	const channel = await discord(() =>
		guild.channels.create({
			name: HUB_NAME,
			type: ChannelType.GuildVoice,
			parent: category.id,
			reason: `Voice hub created by ${i.user.tag}`,
		}),
	);
	try {
		addHub(ctx.db, guild.id, channel.id);
	} catch (err) {
		await channel
			.delete('Voice hub: rollback')
			.catch((e) =>
				ctx.logger.warn({ err: e }, 'Failed to delete hub after error'),
			);
		throw err;
	}
	await reply(
		i,
		`Hub created: <#${channel.id}>. Members who join it get their own voice channel.`,
	);
}

async function hubDelete(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const picked = i.options.getChannel('channel', true, [
		ChannelType.GuildVoice,
	]);
	if (!isHub(ctx.db, picked.id)) {
		throw new UserError('This channel is not a voice hub.');
	}
	const channel = guild.channels.cache.get(picked.id);
	await discord(async () => {
		await channel?.delete(`Voice hub deleted by ${i.user.tag}`);
	});
	removeHub(ctx.db, guild.id, picked.id);
	await reply(i, 'Hub deleted.');
}

async function rename(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
): Promise<void> {
	const { channel } = requireOwnedTemp(i, ctx);
	const name = i.options.getString('name', true).trim();
	if (name.length < 1 || name.length > 100) {
		throw new UserError('The name must be 1 to 100 characters long.');
	}
	// A failed rename still uses its slot, because Discord may have counted it.
	const res = renameLimiter.tryRename(channel.id, Date.now());
	if (!res.ok) {
		throw new UserError(
			`You can rename this channel again in ${formatDuration(Math.ceil(res.retryAfterMs / 1000))}.`,
		);
	}
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	await discord(() => channel.setName(name, `Renamed by ${i.user.tag}`));
	await reply(i, 'Channel renamed.');
}

async function limit(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
): Promise<void> {
	const { channel } = requireOwnedTemp(i, ctx);
	const n = i.options.getInteger('number', true);
	if (n < 0 || n > MAX_USER_LIMIT) {
		throw new UserError(`The limit must be between 0 and ${MAX_USER_LIMIT}.`);
	}
	await discord(() => channel.setUserLimit(n, `Limit set by ${i.user.tag}`));
	await reply(i, n === 0 ? 'User limit removed.' : `User limit set to ${n}.`);
}

async function lock(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	locked: boolean,
): Promise<void> {
	const { guild, channel } = requireOwnedTemp(i, ctx);
	await discord(() =>
		channel.permissionOverwrites.edit(
			guild.id,
			{ Connect: locked ? false : null },
			{ reason: `${locked ? 'Locked' : 'Unlocked'} by ${i.user.tag}` },
		),
	);
	await reply(i, locked ? 'Channel locked.' : 'Channel unlocked.');
}

async function invite(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
): Promise<void> {
	const { guild, channel } = requireOwnedTemp(i, ctx);
	const user = i.options.getUser('member', true);
	const target = await fetchMember(guild, user.id);
	await discord(() =>
		channel.permissionOverwrites.edit(
			target,
			{ ViewChannel: true, Connect: true },
			{ reason: `Invited by ${i.user.tag}` },
		),
	);
	await reply(i, `<@${user.id}> can now join this channel.`);
}

async function kick(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
): Promise<void> {
	const { guild, channel } = requireOwnedTemp(i, ctx);
	const user = i.options.getUser('member', true);
	if (user.id === i.user.id) throw new UserError("You can't kick yourself.");
	if (user.bot) throw new UserError("You can't kick a bot.");
	const target = await fetchMember(guild, user.id);
	await discord(async () => {
		await channel.permissionOverwrites.edit(
			target,
			{ Connect: false, ViewChannel: null },
			{ reason: `Removed by ${i.user.tag}` },
		);
		// Only leaves the voice channel; never removed from the server.
		if (target.voice.channelId === channel.id) await target.voice.disconnect();
	});
	await reply(i, `<@${user.id}> was removed from this channel.`);
}

async function transfer(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
): Promise<void> {
	const { guild, channel } = requireOwnedTemp(i, ctx);
	const user = i.options.getUser('member', true);
	if (user.bot) throw new UserError("You can't transfer it to a bot.");
	if (user.id === i.user.id || !channel.members.has(user.id)) {
		throw new UserError('This member must be in your channel.');
	}
	const owned = tempOwnedBy(ctx.db, guild.id, user.id);
	if (owned && owned.channelId !== channel.id) {
		throw new UserError('This member already owns a temporary channel.');
	}
	const target = await fetchMember(guild, user.id);
	await discord(async () => {
		const reason = `Transferred by ${i.user.tag}`;
		await channel.permissionOverwrites.edit(
			target,
			{ ViewChannel: true, Connect: true, MoveMembers: true },
			{ reason },
		);
		await channel.permissionOverwrites.edit(
			i.user.id,
			{ MoveMembers: null },
			{ reason },
		);
	});
	setTempOwner(ctx.db, channel.id, user.id);
	await reply(i, `<@${user.id}> now owns this channel.`);
}

export const voiceCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('voice')
		.setDescription('Manage voice hubs and your temporary voice channel')
		.setContexts(InteractionContextType.Guild)
		.addSubcommandGroup((g) =>
			g
				.setName('hub')
				.setDescription('Manage voice hubs')
				.addSubcommand((s) =>
					s
						.setName('create')
						.setDescription('Create a hub in a category')
						.addChannelOption((o) =>
							o
								.setName('category')
								.setDescription('Category for the hub')
								.addChannelTypes(ChannelType.GuildCategory)
								.setRequired(true),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('delete')
						.setDescription('Delete a hub')
						.addChannelOption((o) =>
							o
								.setName('channel')
								.setDescription('The hub to delete')
								.addChannelTypes(ChannelType.GuildVoice)
								.setRequired(true),
						),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('rename')
				.setDescription('Rename your temporary channel')
				.addStringOption((o) =>
					o
						.setName('name')
						.setDescription('New name')
						.setMinLength(1)
						.setMaxLength(100)
						.setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('limit')
				.setDescription('Set the user limit (0 for none)')
				.addIntegerOption((o) =>
					o
						.setName('number')
						.setDescription('Maximum number of members')
						.setMinValue(0)
						.setMaxValue(MAX_USER_LIMIT)
						.setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s.setName('lock').setDescription('Stop new members from joining'),
		)
		.addSubcommand((s) =>
			s.setName('unlock').setDescription('Let everyone join again'),
		)
		.addSubcommand((s) =>
			s
				.setName('invite')
				.setDescription('Let a member join your channel')
				.addUserOption((o) =>
					o.setName('member').setDescription('Member').setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('kick')
				.setDescription('Remove a member from your channel')
				.addUserOption((o) =>
					o.setName('member').setDescription('Member').setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('transfer')
				.setDescription('Give your channel to another member')
				.addUserOption((o) =>
					o.setName('member').setDescription('New owner').setRequired(true),
				),
		),
	access: COMMAND_ACCESS.voice as { level: 'everyone' },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		if (i.options.getSubcommandGroup() === 'hub') {
			requireAccess('voice hub', i, ctx, guild);
			if (i.options.getSubcommand() === 'create')
				await hubCreate(i, ctx, guild);
			else await hubDelete(i, ctx, guild);
			return;
		}
		switch (i.options.getSubcommand()) {
			case 'rename':
				return rename(i, ctx);
			case 'limit':
				return limit(i, ctx);
			case 'lock':
				return lock(i, ctx, true);
			case 'unlock':
				return lock(i, ctx, false);
			case 'invite':
				return invite(i, ctx);
			case 'kick':
				requireAccess('voice kick', i, ctx, guild);
				return kick(i, ctx);
			default:
				return transfer(i, ctx);
		}
	},
};

async function counterCreate(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const type = i.options.getString('type', true) as CounterType;
	const category = i.options.getChannel('category', false, [
		ChannelType.GuildCategory,
	]);
	const facts = await guildFacts(
		guild,
		type === 'humans' || type === 'bots',
		(err) => ctx.logger.warn({ err }, 'Could not fetch members'),
	);
	const channel = await discord(() =>
		guild.channels.create({
			name: counterName(type, countFor(type, facts)),
			type: ChannelType.GuildVoice,
			parent: category?.id,
			permissionOverwrites: [
				{ id: guild.id, deny: PermissionFlagsBits.Connect },
			],
			reason: `Counter created by ${i.user.tag}`,
		}),
	);
	try {
		addCounter(ctx.db, { guildId: guild.id, channelId: channel.id, type });
	} catch (err) {
		await channel
			.delete('Counter: rollback')
			.catch((e) =>
				ctx.logger.warn({ err: e }, 'Failed to delete counter after error'),
			);
		throw err;
	}
	await reply(
		i,
		`Counter created: <#${channel.id}>. It updates every 10 minutes.`,
	);
}

async function counterDelete(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const picked = i.options.getChannel('channel', true, [
		ChannelType.GuildVoice,
	]);
	if (!getCounter(ctx.db, picked.id)) {
		throw new UserError('This channel is not a counter.');
	}
	await discord(async () => {
		await guild.channels.cache
			.get(picked.id)
			?.delete(`Counter deleted by ${i.user.tag}`);
	});
	removeCounter(ctx.db, guild.id, picked.id);
	await reply(i, 'Counter deleted.');
}

export const counterCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('counter')
		.setDescription('Manage statistics channels')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s
				.setName('create')
				.setDescription('Create a channel that shows a live count')
				.addStringOption((o) =>
					o
						.setName('type')
						.setDescription('What to count')
						.addChoices(...counterTypes.map((t) => ({ name: t, value: t })))
						.setRequired(true),
				)
				.addChannelOption((o) =>
					o
						.setName('category')
						.setDescription('Category for the counter')
						.addChannelTypes(ChannelType.GuildCategory),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('delete')
				.setDescription('Delete a counter')
				.addChannelOption((o) =>
					o
						.setName('channel')
						.setDescription('The counter to delete')
						.addChannelTypes(ChannelType.GuildVoice)
						.setRequired(true),
				),
		),
	access: COMMAND_ACCESS.counter as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		if (i.options.getSubcommand() === 'create') {
			await counterCreate(i, ctx, guild);
		} else await counterDelete(i, ctx, guild);
	},
};
