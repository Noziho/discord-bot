import type { EventHandler } from '../../core/module.js';
import { forgetChannel } from './store.js';
import { onVoiceState, sweepTemps } from './temp.js';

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
		},
	},
];
