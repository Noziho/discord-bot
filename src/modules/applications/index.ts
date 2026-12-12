import type { ComponentHandler, Module } from '../../core/module.js';
import { parseId } from '../../core/parse.js';
import { startApplication, submitApplication } from './apply.js';
import { applicationCommand } from './commands.js';
import { askDecision, decide } from './decide.js';
import { applicationsEvents } from './events.js';

const applicationComponents: ComponentHandler = {
	prefix: 'application',
	async execute(i, ctx) {
		const [, action, rawId] = i.customId.split(':');
		const id = parseId(rawId);
		if (id === null) return;
		if (action === 'apply' && i.isButton()) await startApplication(i, ctx, id);
		else if (action === 'submit' && i.isModalSubmit()) {
			await submitApplication(i, ctx, id);
		} else if ((action === 'accept' || action === 'reject') && i.isButton()) {
			await askDecision(i, ctx, action, id);
		} else if (
			(action === 'accept-reason' || action === 'reject-reason') &&
			i.isModalSubmit()
		) {
			await decide(
				i,
				ctx,
				action === 'accept-reason' ? 'accept' : 'reject',
				id,
			);
		}
	},
};

export const applicationsModule: Module = {
	name: 'applications',
	commands: [applicationCommand],
	components: [applicationComponents],
	events: applicationsEvents,
};
