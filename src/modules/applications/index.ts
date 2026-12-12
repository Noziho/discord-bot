import type { ComponentHandler, Module } from '../../core/module.js';
import { parseId } from '../../core/parse.js';
import { startApplication, submitApplication } from './apply.js';
import { applicationCommand } from './commands.js';

const applicationComponents: ComponentHandler = {
	prefix: 'application',
	async execute(i, ctx) {
		const [, action, rawId] = i.customId.split(':');
		const id = parseId(rawId);
		if (id === null) return;
		if (action === 'apply' && i.isButton()) await startApplication(i, ctx, id);
		else if (action === 'submit' && i.isModalSubmit()) {
			await submitApplication(i, ctx, id);
		}
		// Task 5: accept / reject and their reason modals.
	},
};

export const applicationsModule: Module = {
	name: 'applications',
	commands: [applicationCommand],
	components: [applicationComponents],
};
