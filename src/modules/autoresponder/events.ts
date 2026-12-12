import { createCooldown } from '../../core/cooldown.js';
import type { EventHandler } from '../../core/module.js';
import { fillVariables } from '../../core/text.js';
import { findAutoresponse } from './rules.js';
import { listAutoresponses } from './store.js';

// One trigger per 10 s per channel, so a response cannot loop.
const cooldown = createCooldown(10_000);

export const autoresponderEvents: EventHandler[] = [
	{
		event: 'messageCreate',
		async execute(ctx, message) {
			if (
				!message.inGuild() ||
				message.author.bot ||
				message.webhookId ||
				message.system ||
				!message.content
			) {
				return;
			}
			try {
				const row = findAutoresponse(
					listAutoresponses(ctx.db, message.guild.id),
					message.content,
				);
				if (!row) return;
				if (!cooldown.tryConsume(message.channelId).ok) return;
				if (row.response) {
					await message.channel.send({
						content: fillVariables(row.response, {
							userId: message.author.id,
							server: message.guild.name,
						}),
						allowedMentions: { parse: [], users: [message.author.id] },
					});
				} else if (row.reaction) {
					await message.react(row.reaction);
				}
			} catch (err) {
				ctx.logger.warn({ err }, 'Auto-response failed');
			}
		},
	},
];
