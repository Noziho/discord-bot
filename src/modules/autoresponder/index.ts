import type { Module } from '../../core/module.js';
import { autoresponseCommand } from './commands.js';
import { autoresponderEvents } from './events.js';

export const autoresponderModule: Module = {
	name: 'autoresponder',
	commands: [autoresponseCommand],
	events: autoresponderEvents,
};
