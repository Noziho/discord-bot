import type { ComponentHandler, Module } from '../../core/module.js';
import { parseId } from '../../core/parse.js';
import { giveawayCommand } from './commands.js';
import { giveawayEvents } from './events.js';
import { endGiveaway, enterGiveaway } from './run.js';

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
			await endGiveaway(ctx, task.guildId, id);
		});
	},
};
