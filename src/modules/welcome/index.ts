import type { Module } from '../../core/module.js';
import { welcomeCommands } from './commands.js';
import { welcomeEvents } from './events.js';

export const welcomeModule: Module = {
	name: 'welcome',
	commands: welcomeCommands,
	events: welcomeEvents,
};
