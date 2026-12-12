import type { ComponentHandler, Module } from '../../core/module.js';
import { applicationCommand } from './commands.js';

const applicationComponents: ComponentHandler = {
	prefix: 'application',
	async execute(_i, _ctx) {
		// Routed in later tasks: apply / submit (Task 4),
		// accept / reject and their reason modals (Task 5).
	},
};

export const applicationsModule: Module = {
	name: 'applications',
	commands: [applicationCommand],
	components: [applicationComponents],
};
