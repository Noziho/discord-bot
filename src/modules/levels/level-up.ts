import { type Guild, type GuildMember, PermissionFlagsBits } from 'discord.js';
import { assignableIn } from '../../core/assignable-roles.js';
import { levelFromXp } from '../../core/level-math.js';
import type { BotContext } from '../../core/module.js';
import { getLevelConfig, listRewards } from '../../db/levels.js';
import { leveledUp, renderLevelMessage, rewardRoleChanges } from './rules.js';

/** Brings the member's reward roles in line with a level, in one roles.set. */
async function applyRewardRoles(
	ctx: BotContext,
	guild: Guild,
	member: GuildMember,
	level: number,
): Promise<void> {
	const cfg = getLevelConfig(ctx.db, guild.id);
	const rewards = listRewards(ctx.db, guild.id);
	if (rewards.length === 0) return;
	const current = new Set(member.roles.cache.keys());
	current.delete(guild.id);
	const wanted = rewardRoleChanges(rewards, level, cfg.rewardMode, current);
	const me = guild.members.me;
	if (!me) return;
	const live = new Set(
		assignableIn(guild, me, [...wanted.add, ...wanted.remove]),
	);
	const add = wanted.add.filter((id) => live.has(id));
	const remove = wanted.remove.filter((id) => live.has(id));
	if (add.length === 0 && remove.length === 0) return;
	const final = new Set(current);
	for (const id of remove) final.delete(id);
	for (const id of add) final.add(id);
	await member.roles.set([...final], 'Level reward');
}

async function announce(
	ctx: BotContext,
	guild: Guild,
	member: GuildMember,
	level: number,
	sourceChannelId: string | null,
): Promise<void> {
	const cfg = getLevelConfig(ctx.db, guild.id);
	if (cfg.announceMode === 'off') return;
	const channelId =
		cfg.announceMode === 'channel' ? cfg.announceChannelId : sourceChannelId;
	if (!channelId) return;
	const channel = await ctx.client.channels.fetch(channelId).catch(() => null);
	if (
		!channel ||
		channel.isDMBased() ||
		channel.guildId !== guild.id ||
		!channel.isTextBased() ||
		!('send' in channel)
	) {
		return;
	}
	const me = guild.members.me;
	const perms = me ? channel.permissionsFor(me) : null;
	const sendFlag = channel.isThread()
		? PermissionFlagsBits.SendMessagesInThreads
		: PermissionFlagsBits.SendMessages;
	if (!perms?.has(PermissionFlagsBits.ViewChannel) || !perms.has(sendFlag)) {
		return;
	}
	await channel.send({
		content: renderLevelMessage(cfg.announceMessage, member.id, level),
		allowedMentions: { users: [member.id] },
	});
}

/** Gives reward roles and announces when an XP gain crosses a level. */
export async function handleXpGain(
	ctx: BotContext,
	guild: Guild,
	member: GuildMember,
	before: number,
	after: number,
	source: { channelId: string | null },
): Promise<void> {
	const level = leveledUp(before, after);
	if (level === null) return;
	try {
		await applyRewardRoles(ctx, guild, member, level);
	} catch (err) {
		ctx.logger.warn(
			{ err, guildId: guild.id, userId: member.id },
			'Failed to give level reward roles',
		);
	}
	try {
		await announce(ctx, guild, member, level, source.channelId);
	} catch (err) {
		ctx.logger.warn(
			{ err, guildId: guild.id, userId: member.id },
			'Failed to announce a level up',
		);
	}
}

/** Syncs reward roles to the member's current level (no announcement). */
export async function syncRewards(
	ctx: BotContext,
	guild: Guild,
	member: GuildMember,
	xp: number,
): Promise<void> {
	try {
		await applyRewardRoles(ctx, guild, member, levelFromXp(xp).level);
	} catch (err) {
		ctx.logger.warn(
			{ err, guildId: guild.id, userId: member.id },
			'Failed to sync level reward roles',
		);
	}
}
