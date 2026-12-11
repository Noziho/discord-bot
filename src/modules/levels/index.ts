import type { Module } from '../../core/module.js';
import { levelsCommand, xpCommand, xpComponents } from './commands.js';
import { levelsEvents } from './events.js';
import { rankCommand, topCommand, topComponents } from './rank.js';

export const levelsModule: Module = {
	name: 'levels',
	commands: [levelsCommand, xpCommand, rankCommand, topCommand],
	components: [topComponents, xpComponents],
	events: levelsEvents,
};
