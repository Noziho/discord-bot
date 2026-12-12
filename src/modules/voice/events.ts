import type { BotContext, EventHandler } from '../../core/module.js';
import { refreshCounters } from './counters.js';
import { COUNTER_REFRESH_MS } from './rules.js';
import { forgetChannel } from './store.js';
import { onVoiceState, renameLimiter, sweepTemps } from './temp.js';

let timer: NodeJS.Timeout | undefined;

let refreshing = false;

async function safeRefresh(ctx: BotContext): Promise<void> {
	if (refreshing) return;
	refreshing = true;
	try {
		await refreshCounters(ctx);
	} catch (err) {
		ctx.logger.warn({ err }, 'Counter refresh failed');
	} finally {
		refreshing = false;
	}
}

// Each handler catches its own errors and logs them.
export const voiceEvents: EventHandler[] = [
	{
		event: 'voiceStateUpdate',
		async execute(ctx, oldState, newState) {
			await onVoiceState(ctx, oldState, newState);
		},
	},
	{
		event: 'channelDelete',
		async execute(ctx, channel) {
			try {
				forgetChannel(ctx.db, channel.id);
				renameLimiter.forget(channel.id);
			} catch (err) {
				ctx.logger.warn({ err }, 'Could not forget deleted channel');
			}
		},
	},
	{
		event: 'clientReady',
		async execute(ctx) {
			try {
				await sweepTemps(ctx);
			} catch (err) {
				ctx.logger.warn({ err }, 'Voice sweep failed');
			}
			if (timer) return;
			timer = setInterval(() => {
				void safeRefresh(ctx);
			}, COUNTER_REFRESH_MS);
			timer.unref();
			await safeRefresh(ctx);
		},
	},
];
