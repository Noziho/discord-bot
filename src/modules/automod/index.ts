import type { Module } from '../../core/module.js';
import { automodCommand } from './commands.js';
import { automodEvents } from './events.js';

export const automodModule: Module = {
	name: 'automod',
	commands: [automodCommand],
	events: automodEvents,
};
