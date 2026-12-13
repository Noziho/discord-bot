import type { Module } from '../../core/module.js';
import { gameCommand } from './commands.js';
import { gameComponents } from './components.js';

export const gamesModule: Module = {
	name: 'games',
	commands: [gameCommand],
	components: [gameComponents],
};
