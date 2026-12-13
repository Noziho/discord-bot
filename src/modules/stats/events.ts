import type { BotContext, EventHandler } from '../../core/module.js';
import { countVoiceMinutes, cutoffDay, dayKey } from './rules.js';
import {
	addVoiceMinutes,
	bumpGuild,
	bumpMember,
	pruneBefore,
} from './store.js';

let voiceTimer: NodeJS.Timeout | undefined;
let pruneTimer: NodeJS.Timeout | undefined;
let ticking = false;

function voiceTick(ctx: BotContext): void {
	// A slow tick must not overlap the next one.
	if (ticking) return;
	ticking = true;
	try {
		const day = dayKey(Date.now());
		for (const guild of ctx.client.guilds.cache.values()) {
			try {
				const ids = countVoiceMinutes(
					[...guild.voiceStates.cache.values()].map((s) => ({
						userId: s.id,
						channelId: s.channelId,
						// Unknown member: treated as a bot so it is skipped.
						bot: s.member?.user.bot ?? true,
					})),
					guild.afkChannelId,
				);
				if (ids.length > 0) addVoiceMinutes(ctx.db, guild.id, ids, day);
			} catch (err) {
				ctx.logger.warn({ err, guildId: guild.id }, 'Voice stats tick failed');
			}
		}
	} finally {
		ticking = false;
	}
}

function prune(ctx: BotContext): void {
	try {
		pruneBefore(ctx.db, cutoffDay(Date.now()));
	} catch (err) {
		ctx.logger.warn({ err }, 'Stats prune failed');
	}
}

export const statsEvents: EventHandler[] = [
	{
		event: 'messageCreate',
		async execute(ctx, message) {
			if (
				!message.inGuild() ||
				message.author.bot ||
				message.webhookId ||
				message.system
			) {
				return;
			}
			try {
				const day = dayKey(Date.now());
				bumpGuild(ctx.db, message.guildId, day, 'messages');
				bumpMember(ctx.db, message.guildId, message.author.id, day, 'messages');
			} catch (err) {
				ctx.logger.warn(
					{ err, guildId: message.guildId },
					'Message stats failed',
				);
			}
		},
	},
	{
		event: 'guildMemberAdd',
		async execute(ctx, member) {
			try {
				bumpGuild(ctx.db, member.guild.id, dayKey(Date.now()), 'joins');
			} catch (err) {
				ctx.logger.warn({ err, guildId: member.guild.id }, 'Join stats failed');
			}
		},
	},
	{
		event: 'guildMemberRemove',
		async execute(ctx, member) {
			try {
				bumpGuild(ctx.db, member.guild.id, dayKey(Date.now()), 'leaves');
			} catch (err) {
				ctx.logger.warn(
					{ err, guildId: member.guild.id },
					'Leave stats failed',
				);
			}
		},
	},
	{
		event: 'clientReady',
		async execute(ctx) {
			if (voiceTimer) return;
			prune(ctx);
			voiceTimer = setInterval(() => voiceTick(ctx), 60_000);
			voiceTimer.unref();
			pruneTimer = setInterval(() => prune(ctx), 86_400_000);
			pruneTimer.unref();
		},
	},
];
