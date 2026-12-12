import type { ComponentHandler, Module } from '../../core/module.js';
import { parseId } from '../../core/parse.js';
import { giveawayCommand } from './commands.js';
import { giveawayEvents } from './events.js';
import { endGiveaway, enterGiveaway } from './run.js';
import { setTaskId } from './store.js';

const RETRY_MS = 5 * 60 * 1000;

const giveawayComponents: ComponentHandler = {
	prefix: 'giveaway',
	async execute(i, ctx) {
		const [, action, rawId] = i.customId.split(':');
		const id = parseId(rawId);
		if (id === null) return;
		if (action === 'enter' && i.isButton()) await enterGiveaway(i, ctx, id);
	},
};

export const giveawaysModule: Module = {
	name: 'giveaways',
	commands: [giveawayCommand],
	components: [giveawayComponents],
	events: giveawayEvents,
	setup(ctx) {
		ctx.scheduler.on('giveaway:end', async (task) => {
			const raw = (task.payload as { giveawayId?: unknown } | null)?.giveawayId;
			const id = parseId(String(raw));
			if (id === null) {
				ctx.logger.warn({ payload: task.payload }, 'bad giveaway:end payload');
				return;
			}
			const result = await endGiveaway(ctx, task.guildId, id);
			if (result !== 'failed') return;
			const retryAt = new Date(Date.now() + RETRY_MS);
			const taskId = ctx.scheduler.schedule(
				'giveaway:end',
				task.guildId,
				retryAt,
				{ giveawayId: id },
			);
			setTaskId(ctx.db, id, taskId);
			ctx.logger.warn(
				{ giveawayId: id, retryAt },
				'could not end giveaway, retrying later',
			);
		});
	},
};
