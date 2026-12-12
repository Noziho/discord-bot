import type { Module } from '../../core/module.js';
import { automodCommand } from './commands.js';

export const automodModule: Module = {
	name: 'automod',
	commands: [automodCommand],
	events: [],
};
