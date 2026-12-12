import type { Module } from '../../core/module.js';
import { counterCommand, voiceCommand } from './commands.js';
import { voiceEvents } from './events.js';

export const voiceModule: Module = {
	name: 'voice',
	commands: [voiceCommand, counterCommand],
	events: voiceEvents,
};
