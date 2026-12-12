import type { Guild } from 'discord.js';
import { assignableIn } from '../../core/assignable-roles.js';
import { reactionKey } from '../../core/emoji.js';
import type { BotContext, EventHandler } from '../../core/module.js';

import { deleteByMessage, deleteByRole, getReactionRole } from './store.js';

async function applyReactionRole(
	ctx: BotContext,
	reaction: {
		emoji: { id: string | null; name: string | null };
		message: { id: string; guildId: string | null; guild: Guild | null };
	},
	userId: string,
	give: boolean,
): Promise<void> {
	const guild = reaction.message.guild ?? null;
	const guildId = reaction.message.guildId ?? guild?.id;
	if (!guildId) return;
	const key = reactionKey(reaction.emoji);
	if (!key) return;
	const rule = getReactionRole(ctx.db, reaction.message.id, key);
	if (!rule) return;
	const g = guild ?? ctx.client.guilds.cache.get(guildId);
	if (!g) return;
	const member = await g.members.fetch(userId);
	if (member.user.bot) return;
	const me = g.members.me ?? (await g.members.fetchMe());
	const ok = assignableIn(g, me, [rule.roleId]);
	if (ok.length === 0) return;
	if (give) await member.roles.add(rule.roleId, 'Reaction role');
	else await member.roles.remove(rule.roleId, 'Reaction role');
}

export const rolesEvents: EventHandler[] = [
	{
		event: 'messageReactionAdd',
		async execute(ctx, reaction, user) {
			try {
				await applyReactionRole(ctx, reaction, user.id, true);
			} catch (err) {
				ctx.logger.warn({ err }, 'Failed to give a reaction role');
			}
		},
	},
	{
		event: 'messageReactionRemove',
		async execute(ctx, reaction, user) {
			try {
				await applyReactionRole(ctx, reaction, user.id, false);
			} catch (err) {
				ctx.logger.warn({ err }, 'Failed to remove a reaction role');
			}
		},
	},
	{
		event: 'messageDelete',
		async execute(ctx, message) {
			try {
				deleteByMessage(ctx.db, message.id);
			} catch (err) {
				ctx.logger.warn({ err }, 'Failed to clean up deleted message');
			}
		},
	},
	{
		event: 'messageDeleteBulk',
		async execute(ctx, messages) {
			for (const id of messages.keys()) {
				try {
					deleteByMessage(ctx.db, id);
				} catch (err) {
					ctx.logger.warn({ err, messageId: id }, 'Failed to clean up message');
				}
			}
		},
	},
	{
		event: 'roleDelete',
		async execute(ctx, role) {
			try {
				deleteByRole(ctx.db, role.guild.id, role.id);
			} catch (err) {
				ctx.logger.warn({ err }, 'Failed to clean up deleted role');
			}
		},
	},
];
