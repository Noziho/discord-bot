import type { BotContext, EventHandler } from '../../core/module.js';
import { cancelByChannel, cancelByMessage } from './store.js';

function cancelTask(ctx: BotContext, taskId: number | null): void {
	if (taskId !== null) ctx.scheduler.cancel(taskId);
}

export const giveawayEvents: EventHandler[] = [
	{
		event: 'messageDelete',
		async execute(ctx, message) {
			try {
				const g = cancelByMessage(ctx.db, message.id);
				if (g) cancelTask(ctx, g.taskId);
			} catch (err) {
				ctx.logger.warn({ err }, 'could not cancel a deleted giveaway');
			}
		},
	},
	{
		event: 'messageDeleteBulk',
		async execute(ctx, messages) {
			for (const id of messages.keys()) {
				try {
					const g = cancelByMessage(ctx.db, id);
					if (g) cancelTask(ctx, g.taskId);
				} catch (err) {
					ctx.logger.warn(
						{ err, messageId: id },
						'could not cancel a deleted giveaway',
					);
				}
			}
		},
	},
	{
		event: 'channelDelete',
		async execute(ctx, channel) {
			try {
				for (const g of cancelByChannel(ctx.db, channel.id)) {
					try {
						cancelTask(ctx, g.taskId);
					} catch (err) {
						ctx.logger.warn({ err, giveawayId: g.id }, 'could not cancel task');
					}
				}
			} catch (err) {
				ctx.logger.warn(
					{ err },
					'could not cancel giveaways of a deleted channel',
				);
			}
		},
	},
];
