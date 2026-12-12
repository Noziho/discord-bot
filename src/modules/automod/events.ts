import type { EventHandler } from '../../core/module.js';
import { checkMessage } from './enforce.js';
import { removeExemption } from './store.js';

export const automodEvents: EventHandler[] = [
	{
		event: 'messageCreate',
		async execute(ctx, message) {
			await checkMessage(ctx, message, false);
		},
	},
	{
		event: 'messageUpdate',
		async execute(ctx, before, after) {
			if (before.content !== null && before.content === after.content) return;
			await checkMessage(ctx, after, true);
		},
	},
	{
		event: 'roleDelete',
		async execute(ctx, role) {
			try {
				removeExemption(ctx.db, role.guild.id, 'role', role.id);
			} catch (err) {
				ctx.logger.warn({ err }, 'Failed to drop a deleted role exemption');
			}
		},
	},
	{
		event: 'channelDelete',
		async execute(ctx, channel) {
			if (channel.isDMBased()) return;
			try {
				removeExemption(ctx.db, channel.guild.id, 'channel', channel.id);
			} catch (err) {
				ctx.logger.warn({ err }, 'Failed to drop a deleted channel exemption');
			}
		},
	},
];
