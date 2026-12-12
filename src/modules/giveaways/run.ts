import {
	type ButtonInteraction,
	type Guild,
	type GuildTextBasedChannel,
	MessageFlags,
} from 'discord.js';
import { UserError } from '../../core/errors.js';
import { levelFromXp } from '../../core/level-math.js';
import type { BotContext } from '../../core/module.js';
import type { Db } from '../../db/index.js';
import { getXp } from '../../db/levels.js';
import {
	entryProblem,
	giveawayMessage,
	pickWinners,
	winnersAnnouncement,
} from './rules.js';
import {
	finishGiveaway,
	type Giveaway,
	getGiveaway,
	listEntries,
	toggleEntry,
} from './store.js';

const ENDED = 'This giveaway has ended.';

export function memberLevel(db: Db, guildId: string, userId: string): number {
	return levelFromXp(getXp(db, guildId, userId)).level;
}

export async function enterGiveaway(
	i: ButtonInteraction,
	ctx: BotContext,
	giveawayId: number,
): Promise<void> {
	if (!i.inCachedGuild()) return;
	const g = getGiveaway(ctx.db, i.guildId, giveawayId);
	if (g?.status !== 'open' || g.endsAt.getTime() <= Date.now()) {
		throw new UserError(ENDED);
	}
	const alreadyIn = listEntries(ctx.db, g.id).includes(i.user.id);
	if (!alreadyIn) {
		const problem = entryProblem(
			{
				roleIds: [...i.member.roles.cache.keys()],
				level: memberLevel(ctx.db, i.guildId, i.user.id),
			},
			g,
		);
		if (problem) throw new UserError(problem);
	}
	const result = toggleEntry(ctx.db, g.id, i.user.id);
	if (!result) throw new UserError(ENDED);
	await i.update(giveawayMessage(g, result.count));
	await i.followUp({
		content: result.joined
			? 'You entered the giveaway. Good luck!'
			: 'You left the giveaway.',
		flags: MessageFlags.Ephemeral,
	});
}

const FETCH_CHUNK = 100;

/** Entrants (minus `exclude`) still in the server, not bots, and still eligible. */
export async function validCandidates(
	guild: Guild,
	db: Db,
	g: Giveaway,
	exclude: string[] = [],
	logger?: BotContext['logger'],
): Promise<string[]> {
	const skip = new Set(exclude);
	const ids = listEntries(db, g.id).filter((id) => !skip.has(id));
	const valid: string[] = [];
	for (let n = 0; n < ids.length; n += FETCH_CHUNK) {
		const chunk = ids.slice(n, n + FETCH_CHUNK);
		let members: Awaited<ReturnType<typeof guild.members.fetch>>;
		try {
			members = await guild.members.fetch({ user: chunk });
		} catch (err) {
			logger?.warn(
				{ err, giveawayId: g.id },
				'could not fetch giveaway entrants',
			);
			continue;
		}
		for (const member of members.values()) {
			if (member.user.bot) continue;
			const problem = entryProblem(
				{
					roleIds: [...member.roles.cache.keys()],
					level: memberLevel(db, guild.id, member.id),
				},
				g,
			);
			if (problem === null) valid.push(member.id);
		}
	}
	return valid;
}

async function fetchTextChannel(
	guild: Guild,
	channelId: string,
): Promise<GuildTextBasedChannel | null> {
	try {
		const channel = await guild.channels.fetch(channelId);
		return channel?.isTextBased() ? (channel as GuildTextBasedChannel) : null;
	} catch {
		return null;
	}
}

/** Edits the giveaway message to match `g`; false if it is gone or failed. */
export async function refreshGiveawayMessage(
	ctx: BotContext,
	guild: Guild,
	g: Giveaway,
): Promise<boolean> {
	try {
		if (!g.messageId) return false;
		const channel = await fetchTextChannel(guild, g.channelId);
		if (!channel) return false;
		const message = await channel.messages.fetch(g.messageId);
		await message.edit(giveawayMessage(g, listEntries(ctx.db, g.id).length));
		return true;
	} catch (err) {
		ctx.logger.warn({ err, giveawayId: g.id }, 'could not update giveaway');
		return false;
	}
}

/** Replies to the giveaway message, or posts in its channel if it is gone. */
export async function announce(
	ctx: BotContext,
	guild: Guild,
	g: Giveaway,
	content: string,
	userIds: string[],
): Promise<void> {
	try {
		const channel = await fetchTextChannel(guild, g.channelId);
		if (!channel) return;
		const allowedMentions = { users: userIds, repliedUser: false };
		if (g.messageId) {
			try {
				const message = await channel.messages.fetch(g.messageId);
				await message.reply({ content, allowedMentions });
				return;
			} catch {
				// message gone: fall back to a plain post below
			}
		}
		await channel.send({ content, allowedMentions });
	} catch (err) {
		ctx.logger.warn({ err, giveawayId: g.id }, 'could not announce giveaway');
	}
}

export async function endGiveaway(
	ctx: BotContext,
	guildId: string,
	giveawayId: number,
): Promise<'ended' | 'not-open'> {
	try {
		const g = getGiveaway(ctx.db, guildId, giveawayId);
		if (g?.status !== 'open') return 'not-open';
		const guild = ctx.client.guilds.cache.get(guildId);
		if (!guild) {
			ctx.logger.warn({ giveawayId }, 'giveaway guild not found, no winners');
			return finishGiveaway(ctx.db, g.id, []) ? 'ended' : 'not-open';
		}
		const winners = pickWinners(
			await validCandidates(guild, ctx.db, g, [], ctx.logger),
			g.winnerCount,
		);
		if (!finishGiveaway(ctx.db, g.id, winners)) return 'not-open';
		const ended: Giveaway = { ...g, status: 'ended', winnerIds: winners };
		await refreshGiveawayMessage(ctx, guild, ended);
		await announce(
			ctx,
			guild,
			ended,
			winnersAnnouncement(g.prize, winners),
			winners,
		);
		return 'ended';
	} catch (err) {
		ctx.logger.warn({ err, giveawayId }, 'could not end giveaway');
		return 'not-open';
	}
}
