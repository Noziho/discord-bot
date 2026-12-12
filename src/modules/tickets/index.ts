import type { ComponentHandler, Module } from '../../core/module.js';
import { parseId } from '../../core/parse.js';
import { askClose, claim, closeTicket } from './actions.js';
import { ticketCommand, ticketsCommand } from './commands.js';
import { ticketsEvents } from './events.js';
import { askReason, openTicket } from './open.js';

const ticketComponents: ComponentHandler = {
	prefix: 'ticket',
	async execute(i, ctx) {
		const [, action, rawId] = i.customId.split(':');
		if (i.isModalSubmit()) {
			const id = parseId(rawId);
			if (action === 'reason' && id !== null) await openTicket(i, ctx, id);
			return;
		}
		if (action === 'open' && i.isButton()) {
			const id = parseId(rawId);
			if (id !== null) await askReason(i, ctx, id);
			return;
		}
		if (action === 'menu' && i.isStringSelectMenu()) {
			const id = parseId(i.values[0]);
			if (id !== null) await askReason(i, ctx, id);
			return;
		}
		if (!i.isButton()) return;
		const id = parseId(rawId);
		if (id === null) return;
		if (action === 'claim') await claim(i, ctx, id);
		else if (action === 'close') await askClose(i, ctx, id);
		else if (action === 'close-confirm') await closeTicket(i, ctx, id);
	},
};

export const ticketsModule: Module = {
	name: 'tickets',
	commands: [ticketsCommand, ticketCommand],
	events: ticketsEvents,
	components: [ticketComponents],
};
