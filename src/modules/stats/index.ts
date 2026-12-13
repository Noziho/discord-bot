import type { Module } from '../../core/module.js';
import { statsCommand } from './commands.js';
import { statsEvents } from './events.js';

export const statsModule: Module = {
	name: 'stats',
	commands: [statsCommand],
	events: statsEvents,
};
