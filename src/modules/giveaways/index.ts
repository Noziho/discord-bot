import type { ComponentHandler, Module } from '../../core/module.js';
import { parseId } from '../../core/parse.js';
import { giveawayCommand } from './commands.js';
import { enterGiveaway } from './run.js';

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
	setup() {
		// Task 4 registers the 'giveaway:end' scheduler handler here.
	},
};
