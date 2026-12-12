import type { Module } from '../../core/module.js';
import { voiceCommand } from './commands.js';
import { voiceEvents } from './events.js';

export const voiceModule: Module = {
	name: 'voice',
	commands: [voiceCommand],
	events: voiceEvents,
};
