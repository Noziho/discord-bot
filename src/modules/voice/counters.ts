import type { Guild } from 'discord.js';
import type { BotContext } from '../../core/module.js';
import { counterName, countFor, type GuildFacts } from './rules.js';
import { type CounterRow, listCounters, removeCounter } from './store.js';

export async function guildFacts(
	guild: Guild,
	needBots: boolean,
	warn?: (err: unknown) => void,
): Promise<GuildFacts> {
	if (needBots && guild.members.cache.size < guild.memberCount) {
		try {
			await guild.members.fetch();
		} catch (err) {
			// Falls back to the members already in the cache.
			warn?.(err);
		}
	}
	return {
		memberCount: guild.memberCount,
		botCount: guild.members.cache.filter((m) => m.user.bot).size,
		inVoice: guild.voiceStates.cache.filter(
			(v) => v.channelId !== null && !v.member?.user.bot,
		).size,
		boosts: guild.premiumSubscriptionCount ?? 0,
	};
}

export async function refreshCounters(ctx: BotContext): Promise<void> {
	const byGuild = new Map<string, CounterRow[]>();
	for (const row of listCounters(ctx.db)) {
		byGuild.set(row.guildId, [...(byGuild.get(row.guildId) ?? []), row]);
	}
	for (const [guildId, rows] of byGuild) {
		const guild = ctx.client.guilds.cache.get(guildId);
		if (!guild?.available) continue;
		try {
			const facts = await guildFacts(
				guild,
				rows.some((r) => r.type === 'humans' || r.type === 'bots'),
				(err) => ctx.logger.warn({ err, guildId }, 'Could not fetch members'),
			);
			for (const row of rows) {
				try {
					const channel = guild.channels.cache.get(row.channelId);
					if (!channel) {
						removeCounter(ctx.db, guildId, row.channelId);
						continue;
					}
					const name = counterName(row.type, countFor(row.type, facts));
					if (channel.name !== name)
						await channel.setName(name, 'Counter update');
				} catch (err) {
					ctx.logger.warn(
						{ err, channelId: row.channelId },
						'Counter update failed',
					);
				}
			}
		} catch (err) {
			ctx.logger.warn({ err, guildId }, 'Counter refresh failed');
		}
	}
}
