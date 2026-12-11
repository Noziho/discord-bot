import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	type ChatInputCommandInteraction,
	EmbedBuilder,
	type Guild,
	type GuildMember,
	InteractionContextType,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder,
	type User,
} from 'discord.js';
import { COLORS, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import { levelFromXp } from '../../core/level-math.js';
import type {
	BotContext,
	ComponentHandler,
	SlashCommand,
} from '../../core/module.js';
import { COMMAND_ACCESS, hasLevel } from '../../core/permissions.js';
import { actorFromInteraction } from '../../core/registry.js';
import { checkRoleForSetup } from '../../core/role-setup.js';
import { getGuildConfig } from '../../db/guild-config.js';
import {
	addExclusion,
	addReward,
	addXp,
	getLevelConfig,
	listMultipliers,
	listRewards,
	removeExclusion,
	removeMultiplier,
	removeReward,
	resetGuild,
	resetMember,
	setMultiplier,
	updateLevelConfig,
} from '../../db/levels.js';
import { syncRewards } from './level-up.js';

const EXCLUDABLE_CHANNEL_TYPES = [
	ChannelType.GuildText,
	ChannelType.GuildAnnouncement,
	ChannelType.GuildVoice,
	ChannelType.GuildStageVoice,
	ChannelType.GuildCategory,
	ChannelType.GuildForum,
	ChannelType.GuildMedia,
] as const;

const MAX_XP_AMOUNT = 1_000_000;
const FIELD_LIMIT = 1024;

function requireGuild(i: { guild: Guild | null }): Guild {
	if (!i.guild) throw new UserError('This command only works in a server.');
	return i.guild;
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

/** Joins lines, cutting the list so it fits an embed field. */
function clip(lines: string[]): string {
	if (lines.length === 0) return 'None';
	let out = '';
	for (let n = 0; n < lines.length; n++) {
		const line = lines[n] as string;
		const rest = lines.length - n - 1;
		const suffix = rest > 0 ? `\n…and ${rest} more` : '';
		const next = out ? `${out}\n${line}` : line;
		if (next.length + suffix.length > FIELD_LIMIT) {
			return `${out}\n…and ${lines.length - n} more`.trimStart();
		}
		out = next;
	}
	return out;
}

async function rewardAdd(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const level = i.options.getInteger('level', true);
	const role = await checkRoleForSetup(i, guild);
	addReward(ctx.db, guild.id, level, role.id);
	await reply(i, `<@&${role.id}> is now given at level ${level}.`);
}

async function exclude(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
	add: boolean,
): Promise<void> {
	const channel = i.options.getChannel('channel', false, [
		...EXCLUDABLE_CHANNEL_TYPES,
	]);
	const role = i.options.getRole('role');
	if ((channel === null) === (role === null)) {
		throw new UserError('Pick a channel or a role.');
	}
	const kind = channel ? 'channel' : 'role';
	const id = (channel ?? role)?.id as string;
	const mention = channel ? `<#${id}>` : `<@&${id}>`;
	if (add) {
		if (!addExclusion(ctx.db, guild.id, kind, id)) {
			throw new UserError('Already excluded.');
		}
		await reply(i, `${mention} no longer earns XP.`);
	} else {
		if (!removeExclusion(ctx.db, guild.id, kind, id)) {
			throw new UserError('That is not excluded.');
		}
		await reply(i, `${mention} can earn XP again.`);
	}
}

async function announce(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const mode = i.options.getString('mode', true) as 'same' | 'channel' | 'off';
	const picked = i.options.getChannel('channel', false, [
		ChannelType.GuildText,
		ChannelType.GuildAnnouncement,
	]);
	const message = i.options.getString('message');
	let channelId: string | null | undefined;
	if (mode === 'channel') {
		if (!picked) throw new UserError('Pick the announcement channel.');
		const channel = await guild.channels.fetch(picked.id).catch(() => null);
		const me = guild.members.me ?? (await guild.members.fetchMe());
		const perms = channel?.permissionsFor(me);
		if (
			!perms?.has(PermissionFlagsBits.ViewChannel) ||
			!perms.has(PermissionFlagsBits.SendMessages)
		) {
			throw new UserError("I can't send messages in that channel.");
		}
		channelId = picked.id;
	}
	updateLevelConfig(ctx.db, guild.id, {
		announceMode: mode,
		...(channelId !== undefined ? { announceChannelId: channelId } : {}),
		...(message !== null ? { announceMessage: message } : {}),
	});
	const where =
		mode === 'channel'
			? `in <#${channelId}>`
			: mode === 'same'
				? 'in the channel where the member is chatting'
				: 'disabled';
	const ignored =
		picked && mode !== 'channel'
			? ' (The channel was ignored for this mode.)'
			: '';
	await reply(i, `Level-up announcements: ${where}.${ignored}`);
}

function settings(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const cfg = getLevelConfig(ctx.db, guild.id);
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle('Level settings')
		.addFields(
			{
				name: 'Announcements',
				value:
					cfg.announceMode === 'channel'
						? cfg.announceChannelId
							? `Channel: <#${cfg.announceChannelId}>`
							: 'Mode: channel (no channel set — nothing is announced)'
						: `Mode: ${cfg.announceMode}`,
			},
			{ name: 'Message', value: cfg.announceMessage.slice(0, FIELD_LIMIT) },
			{ name: 'Reward mode', value: cfg.rewardMode },
			{
				name: 'Rewards',
				value: clip(
					listRewards(ctx.db, guild.id).map(
						(r) => `Level ${r.level} → <@&${r.roleId}>`,
					),
				),
			},
			{
				name: 'Multipliers',
				value: clip(
					listMultipliers(ctx.db, guild.id).map(
						(m) => `<@&${m.roleId}> × ${m.value}`,
					),
				),
			},
			{
				name: 'Excluded channels',
				value: clip(cfg.excludedChannelIds.map((id) => `<#${id}>`)),
			},
			{
				name: 'Excluded roles',
				value: clip(cfg.excludedRoleIds.map((id) => `<@&${id}>`)),
			},
		);
	return i
		.reply({
			embeds: [embed],
			flags: MessageFlags.Ephemeral,
			allowedMentions: { parse: [] },
		})
		.then(() => undefined);
}

export const levelsCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('levels')
		.setDescription('Configure levels and XP')
		.setContexts(InteractionContextType.Guild)
		.addSubcommandGroup((g) =>
			g
				.setName('reward')
				.setDescription('Roles given at a level')
				.addSubcommand((s) =>
					s
						.setName('add')
						.setDescription('Give a role when members reach a level')
						.addIntegerOption((o) =>
							o
								.setName('level')
								.setDescription('The level')
								.setMinValue(1)
								.setMaxValue(1000)
								.setRequired(true),
						)
						.addRoleOption((o) =>
							o.setName('role').setDescription('The role').setRequired(true),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('remove')
						.setDescription('Stop giving a reward role')
						.addRoleOption((o) =>
							o.setName('role').setDescription('The role').setRequired(true),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('mode')
						.setDescription('Keep every reward or only the highest one')
						.addStringOption((o) =>
							o
								.setName('mode')
								.setDescription('How rewards combine')
								.addChoices(
									{ name: 'stack', value: 'stack' },
									{ name: 'replace', value: 'replace' },
								)
								.setRequired(true),
						),
				),
		)
		.addSubcommandGroup((g) =>
			g
				.setName('exclude')
				.setDescription('Channels and roles that earn no XP')
				.addSubcommand((s) =>
					s
						.setName('add')
						.setDescription('Exclude a channel or a role')
						.addChannelOption((o) =>
							o
								.setName('channel')
								.setDescription('The channel, category or forum')
								.addChannelTypes(...EXCLUDABLE_CHANNEL_TYPES),
						)
						.addRoleOption((o) => o.setName('role').setDescription('The role')),
				)
				.addSubcommand((s) =>
					s
						.setName('remove')
						.setDescription('Stop excluding a channel or a role')
						.addChannelOption((o) =>
							o
								.setName('channel')
								.setDescription('The channel, category or forum')
								.addChannelTypes(...EXCLUDABLE_CHANNEL_TYPES),
						)
						.addRoleOption((o) => o.setName('role').setDescription('The role')),
				),
		)
		.addSubcommandGroup((g) =>
			g
				.setName('multiplier')
				.setDescription('XP multipliers by role')
				.addSubcommand((s) =>
					s
						.setName('set')
						.setDescription('Set the XP multiplier of a role')
						.addRoleOption((o) =>
							o.setName('role').setDescription('The role').setRequired(true),
						)
						.addNumberOption((o) =>
							o
								.setName('value')
								.setDescription('Multiplier (0.1 to 5)')
								.setMinValue(0.1)
								.setMaxValue(5)
								.setRequired(true),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('remove')
						.setDescription('Remove the multiplier of a role')
						.addRoleOption((o) =>
							o.setName('role').setDescription('The role').setRequired(true),
						),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('announce')
				.setDescription('Configure level-up announcements')
				.addStringOption((o) =>
					o
						.setName('mode')
						.setDescription('Where to announce')
						.addChoices(
							{ name: 'same', value: 'same' },
							{ name: 'channel', value: 'channel' },
							{ name: 'off', value: 'off' },
						)
						.setRequired(true),
				)
				.addChannelOption((o) =>
					o
						.setName('channel')
						.setDescription('Announcement channel (mode channel)')
						.addChannelTypes(
							ChannelType.GuildText,
							ChannelType.GuildAnnouncement,
						),
				)
				.addStringOption((o) =>
					o
						.setName('message')
						.setDescription('Message with {user} and {level}')
						.setMinLength(1)
						.setMaxLength(500),
				),
		)
		.addSubcommand((s) =>
			s.setName('settings').setDescription('Show the level settings'),
		),
	access: COMMAND_ACCESS.levels as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		const group = i.options.getSubcommandGroup(false);
		const sub = i.options.getSubcommand();
		if (group === 'reward') {
			if (sub === 'add') {
				await rewardAdd(i, ctx, guild);
			} else if (sub === 'remove') {
				const role = i.options.getRole('role', true);
				if (!removeReward(ctx.db, guild.id, role.id)) {
					throw new UserError('That role is not a reward.');
				}
				await reply(i, `<@&${role.id}> is no longer a reward.`);
			} else {
				const mode = i.options.getString('mode', true) as 'stack' | 'replace';
				updateLevelConfig(ctx.db, guild.id, { rewardMode: mode });
				await reply(i, `Reward mode: ${mode}.`);
			}
		} else if (group === 'exclude') {
			await exclude(i, ctx, guild, sub === 'add');
		} else if (group === 'multiplier') {
			const role = i.options.getRole('role', true);
			if (sub === 'set') {
				const value = i.options.getNumber('value', true);
				setMultiplier(ctx.db, guild.id, role.id, value);
				await reply(i, `<@&${role.id}> now earns XP × ${value}.`);
			} else {
				if (!removeMultiplier(ctx.db, guild.id, role.id)) {
					throw new UserError('That role has no multiplier.');
				}
				await reply(i, `<@&${role.id}> no longer has a multiplier.`);
			}
		} else if (sub === 'announce') {
			await announce(i, ctx, guild);
		} else {
			await settings(i, ctx, guild);
		}
	},
};

/** The picked user, and their member when they are still in the server. */
async function pickTarget(
	i: ChatInputCommandInteraction,
	guild: Guild,
	required: boolean,
): Promise<{ user: User; member: GuildMember | null } | null> {
	const user = i.options.getUser('member', required);
	if (!user) return null;
	if (user.bot) throw new UserError("Bots don't earn XP.");
	const member = await guild.members.fetch(user.id).catch(() => null);
	return { user, member };
}

async function adjustXp(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
	sign: 1 | -1,
): Promise<void> {
	const amount = i.options.getInteger('amount', true);
	const target = await pickTarget(i, guild, true);
	if (!target) return;
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const { after } = addXp(ctx.db, guild.id, target.user.id, sign * amount);
	// Members who left the server keep their XP but have no roles to sync.
	if (target.member) await syncRewards(ctx, guild, target.member, after);
	await reply(
		i,
		`<@${target.user.id}> now has ${after.toLocaleString('en-US')} XP (level ${levelFromXp(after).level}).`,
	);
}

const NOT_FOR_YOU = 'This button is not for you.';
const RESET_ALL_NOTE = 'Reward roles already given are not removed.';

async function resetXp(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const target = await pickTarget(i, guild, false);
	if (target) {
		await i.deferReply({ flags: MessageFlags.Ephemeral });
		resetMember(ctx.db, guild.id, target.user.id);
		if (target.member) await syncRewards(ctx, guild, target.member, 0);
		await reply(i, `XP reset for <@${target.user.id}>.`);
		return;
	}
	const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId(`xp:reset-all:${i.user.id}`)
			.setLabel('Reset everyone')
			.setStyle(ButtonStyle.Danger),
	);
	await i.reply({
		content: `This will erase the XP of **every member**. ${RESET_ALL_NOTE}`,
		components: [row],
		flags: MessageFlags.Ephemeral,
	});
}

export const xpCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('xp')
		.setDescription('Manage member XP')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s
				.setName('give')
				.setDescription('Give XP to a member')
				.addUserOption((o) =>
					o.setName('member').setDescription('The member').setRequired(true),
				)
				.addIntegerOption((o) =>
					o
						.setName('amount')
						.setDescription('XP to give')
						.setMinValue(1)
						.setMaxValue(MAX_XP_AMOUNT)
						.setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('remove')
				.setDescription('Remove XP from a member')
				.addUserOption((o) =>
					o.setName('member').setDescription('The member').setRequired(true),
				)
				.addIntegerOption((o) =>
					o
						.setName('amount')
						.setDescription('XP to remove')
						.setMinValue(1)
						.setMaxValue(MAX_XP_AMOUNT)
						.setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('reset')
				.setDescription('Reset the XP of a member, or of everyone')
				.addUserOption((o) =>
					o
						.setName('member')
						.setDescription('The member (leave empty to reset everyone)'),
				),
		),
	access: COMMAND_ACCESS.xp as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		const sub = i.options.getSubcommand();
		if (sub === 'give') await adjustXp(i, ctx, guild, 1);
		else if (sub === 'remove') await adjustXp(i, ctx, guild, -1);
		else await resetXp(i, ctx, guild);
	},
};

export const xpComponents: ComponentHandler = {
	prefix: 'xp',
	async execute(i, ctx) {
		if (!i.isButton()) return;
		const [, action, ownerId] = i.customId.split(':');
		if (action !== 'reset-all' || !i.guildId) return;
		// Component handlers bypass command access: check both again here.
		if (i.user.id !== ownerId) throw new UserError(NOT_FOR_YOU);
		const allowed = hasLevel(
			actorFromInteraction(i),
			getGuildConfig(ctx.db, i.guildId),
			COMMAND_ACCESS.xp?.level ?? 'admin',
			COMMAND_ACCESS.xp?.native,
		);
		if (!allowed) {
			throw new UserError("You don't have permission to use this command.");
		}
		const count = resetGuild(ctx.db, i.guildId);
		await i.update({
			content: `XP reset for ${count} members. ${RESET_ALL_NOTE}`,
			components: [],
		});
	},
};
