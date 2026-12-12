import type { Module } from '../../core/module.js';
import { automationCommand } from './commands.js';
import { automationsEvents } from './events.js';

export const automationsModule: Module = {
	name: 'automations',
	commands: [automationCommand],
	events: automationsEvents,
};
