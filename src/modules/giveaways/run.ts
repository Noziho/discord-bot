import { type ButtonInteraction, MessageFlags } from 'discord.js';
import { UserError } from '../../core/errors.js';
import { levelFromXp } from '../../core/level-math.js';
import type { BotContext } from '../../core/module.js';
import type { Db } from '../../db/index.js';
import { getXp } from '../../db/levels.js';
import { entryProblem, giveawayMessage } from './rules.js';
import { getGiveaway, listEntries, toggleEntry } from './store.js';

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
