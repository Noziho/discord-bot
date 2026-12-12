import type { Module } from '../../core/module.js';
import { protectionCommand } from './commands.js';

export const protectionModule: Module = {
	name: 'protection',
	commands: [protectionCommand],
};
