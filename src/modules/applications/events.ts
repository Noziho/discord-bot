import type { EventHandler } from '../../core/module.js';
import { cancelByChannel, cancelByMessage, forgetRole } from './store.js';

export const applicationsEvents: EventHandler[] = [
	{
		event: 'messageDelete',
		async execute(ctx, message) {
			try {
				cancelByMessage(ctx.db, message.id);
			} catch (err) {
				ctx.logger.warn({ err }, 'could not cancel a deleted application');
			}
		},
	},
	{
		event: 'messageDeleteBulk',
		async execute(ctx, messages) {
			for (const id of messages.keys()) {
				try {
					cancelByMessage(ctx.db, id);
				} catch (err) {
					ctx.logger.warn(
						{ err, messageId: id },
						'could not cancel a deleted application',
					);
				}
			}
		},
	},
	{
		event: 'channelDelete',
		async execute(ctx, channel) {
			try {
				cancelByChannel(ctx.db, channel.id);
			} catch (err) {
				ctx.logger.warn(
					{ err },
					'could not cancel applications of a deleted channel',
				);
			}
		},
	},
	{
		event: 'roleDelete',
		async execute(ctx, role) {
			try {
				forgetRole(ctx.db, role.guild.id, role.id);
			} catch (err) {
				ctx.logger.warn({ err }, 'could not forget a deleted application role');
			}
		},
	},
];
