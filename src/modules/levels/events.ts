import type { Guild, GuildMember } from 'discord.js';
import { createCooldown } from '../../core/cooldown.js';
import type { BotContext, EventHandler } from '../../core/module.js';
import {
	addXp,
	addXpMany,
	forgetChannel,
	forgetRole,
	getLevelConfig,
	listMultipliers,
} from '../../db/levels.js';
import { handleXpGain } from './level-up.js';
import {
	isExcluded,
	messageXp,
	multiplierFor,
	TEXT_COOLDOWN_MS,
	VOICE_XP_PER_MINUTE,
	type VoiceMember,
	voiceEarners,
} from './rules.js';

const textCooldown = createCooldown(TEXT_COOLDOWN_MS);
let timer: NodeJS.Timeout | undefined;

function roleIdsOf(member: GuildMember): Set<string> {
	return new Set(member.roles.cache.keys());
}

async function voiceTick(ctx: BotContext, guild: Guild): Promise<void> {
	if (!guild.members.me) return;
	// Nobody can earn alone: skip before touching the database.
	if (guild.voiceStates.cache.size < 2) return;
	const byChannel = new Map<string, GuildMember[]>();
	for (const state of guild.voiceStates.cache.values()) {
		if (!state.channelId || !state.member) continue;
		const list = byChannel.get(state.channelId) ?? [];
		list.push(state.member);
		byChannel.set(state.channelId, list);
	}
	const cfg = getLevelConfig(ctx.db, guild.id);
	const multipliers = listMultipliers(ctx.db, guild.id);
	const gains: { userId: string; amount: number }[] = [];
	const members = new Map<string, GuildMember>();
	const channelOf = new Map<string, string>();
	for (const [channelId, present] of byChannel) {
		if (present.length < 2) continue;
		const channel = guild.channels.cache.get(channelId);
		if (!channel?.isVoiceBased()) continue;
		if (
			isExcluded(
				cfg,
				[channel.id, ...(channel.parentId ? [channel.parentId] : [])],
				new Set(),
			)
		) {
			continue;
		}
		const snapshot: VoiceMember[] = present.map((m) => ({
			userId: m.id,
			bot: m.user.bot,
			// Stage audience (suppressed) members are listeners, not participants.
			deaf: Boolean(m.voice.selfDeaf || m.voice.serverDeaf || m.voice.suppress),
		}));
		for (const userId of voiceEarners(
			snapshot,
			channel.id === guild.afkChannelId,
		)) {
			const member = present.find((m) => m.id === userId);
			if (!member) continue;
			const roles = roleIdsOf(member);
			if (
				isExcluded(
					{ excludedChannelIds: [], excludedRoleIds: cfg.excludedRoleIds },
					[],
					roles,
				)
			) {
				continue;
			}
			gains.push({
				userId,
				amount: Math.round(
					VOICE_XP_PER_MINUTE * multiplierFor(roles, multipliers),
				),
			});
			members.set(userId, member);
			channelOf.set(userId, channel.id);
		}
	}
	if (gains.length === 0) return;
	for (const r of addXpMany(ctx.db, guild.id, gains)) {
		const member = members.get(r.userId);
		if (!member) continue;
		await handleXpGain(ctx, guild, member, r.before, r.after, {
			channelId: channelOf.get(r.userId) ?? null,
		});
	}
}

let ticking = false;

async function tickAll(ctx: BotContext): Promise<void> {
	// A slow tick must not overlap the next one.
	if (ticking) return;
	ticking = true;
	try {
		for (const guild of ctx.client.guilds.cache.values()) {
			try {
				await voiceTick(ctx, guild);
			} catch (err) {
				ctx.logger.warn({ err, guildId: guild.id }, 'Voice XP tick failed');
			}
		}
	} finally {
		ticking = false;
	}
}

export const levelsEvents: EventHandler[] = [
	{
		event: 'messageCreate',
		async execute(ctx, message) {
			if (
				message.author.bot ||
				message.webhookId ||
				message.system ||
				!message.inGuild()
			) {
				return;
			}
			try {
				const guild = message.guild;
				const member =
					message.member ??
					(await guild.members.fetch(message.author.id).catch(() => null));
				if (!member) return;
				const cfg = getLevelConfig(ctx.db, guild.id);
				const channel = message.channel;
				// Channel, then thread parent, then category.
				const channelIds = [
					channel.id,
					channel.parentId,
					channel.isThread() ? channel.parent?.parentId : null,
				].filter((id): id is string => !!id);
				const roles = roleIdsOf(member);
				if (isExcluded(cfg, channelIds, roles)) return;
				if (!textCooldown.tryConsume(`${guild.id}:${member.id}`).ok) return;
				const amount = messageXp(
					Math.random,
					multiplierFor(roles, listMultipliers(ctx.db, guild.id)),
				);
				const { before, after } = addXp(ctx.db, guild.id, member.id, amount);
				await handleXpGain(ctx, guild, member, before, after, {
					channelId: channel.id,
				});
			} catch (err) {
				ctx.logger.warn({ err, guildId: message.guildId }, 'Text XP failed');
			}
		},
	},
	{
		event: 'clientReady',
		async execute(ctx) {
			if (timer) return;
			timer = setInterval(() => {
				void tickAll(ctx);
			}, 60_000);
			timer.unref();
		},
	},
	{
		event: 'roleDelete',
		async execute(ctx, role) {
			try {
				forgetRole(ctx.db, role.guild.id, role.id);
			} catch (err) {
				ctx.logger.warn({ err }, 'Failed to forget a deleted role');
			}
		},
	},
	{
		event: 'channelDelete',
		async execute(ctx, channel) {
			if (channel.isDMBased()) return;
			try {
				forgetChannel(ctx.db, channel.guild.id, channel.id);
			} catch (err) {
				ctx.logger.warn({ err }, 'Failed to forget a deleted channel');
			}
		},
	},
];
