import type { Module } from '../../core/module.js';
import { protectionCommand } from './commands.js';
import { protectionEvents } from './events.js';

export const protectionModule: Module = {
	name: 'protection',
	commands: [protectionCommand],
	events: protectionEvents,
};
