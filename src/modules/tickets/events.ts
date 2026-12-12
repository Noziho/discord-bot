import { ChannelType } from 'discord.js';
import type { BotContext, EventHandler } from '../../core/module.js';
import {
	CLOSE_DELAY_MS,
	deleteTicketChannel,
	scheduleChannelDelete,
} from './actions.js';
import {
	closeByChannel,
	forgetParent,
	forgetRole,
	listClosing,
	listClosingBefore,
	listOpenWithChannel,
	removePanelByMessage,
} from './store.js';

/** Finishes closings interrupted by a restart. Never throws. */
export async function sweepClosing(ctx: BotContext): Promise<void> {
	try {
		const now = Date.now();
		const overdue = listClosingBefore(ctx.db, new Date(now - CLOSE_DELAY_MS));
		const done = new Set<number>();
		for (const t of overdue) {
			done.add(t.id);
			if (t.channelId) await deleteTicketChannel(ctx, t.channelId);
		}
		for (const t of listClosing(ctx.db)) {
			if (done.has(t.id) || !t.channelId) continue;
			const closingAt = t.closingAt?.getTime() ?? now;
			scheduleChannelDelete(ctx, t.channelId, closingAt + CLOSE_DELAY_MS - now);
		}
	} catch (err) {
		ctx.logger.warn({ err }, 'could not sweep closing tickets');
	}
}

/** Closes open tickets whose channel was deleted while the bot was offline. Never throws. */
export function sweepMissingChannels(ctx: BotContext): void {
	try {
		for (const t of listOpenWithChannel(ctx.db)) {
			const guild = ctx.client.guilds.cache.get(t.guildId);
			if (!guild || !t.channelId) continue;
			if (!guild.channels.cache.has(t.channelId)) {
				closeByChannel(ctx.db, t.channelId);
			}
		}
	} catch (err) {
		ctx.logger.warn({ err }, 'could not close tickets with missing channels');
	}
}

export const ticketsEvents: EventHandler[] = [
	{
		event: 'channelDelete',
		async execute(ctx, channel) {
			try {
				closeByChannel(ctx.db, channel.id);
				if (channel.type === ChannelType.GuildCategory) {
					forgetParent(ctx.db, channel.guild.id, channel.id);
				}
			} catch (err) {
				ctx.logger.warn({ err }, 'could not clean up after a deleted channel');
			}
		},
	},
	{
		event: 'messageDelete',
		async execute(ctx, message) {
			try {
				removePanelByMessage(ctx.db, message.id);
			} catch (err) {
				ctx.logger.warn({ err }, 'could not forget a deleted ticket panel');
			}
		},
	},
	{
		event: 'roleDelete',
		async execute(ctx, role) {
			try {
				forgetRole(ctx.db, role.guild.id, role.id);
			} catch (err) {
				ctx.logger.warn({ err }, 'could not forget a deleted staff role');
			}
		},
	},
	{
		event: 'clientReady',
		async execute(ctx) {
			sweepMissingChannels(ctx);
			await sweepClosing(ctx);
		},
	},
];
