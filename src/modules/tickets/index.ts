import type {
	ButtonInteraction,
	StringSelectMenuInteraction,
} from 'discord.js';
import type { ComponentHandler, Module } from '../../core/module.js';
import { ticketsCommand } from './commands.js';
import { openTicket } from './open.js';

function parseId(raw: string | undefined): number | null {
	if (raw === undefined || !/^[1-9]\d{0,15}$/.test(raw)) return null;
	const n = Number(raw);
	return Number.isSafeInteger(n) ? n : null;
}

const ticketComponents: ComponentHandler = {
	prefix: 'ticket',
	async execute(i, ctx) {
		if (!i.isMessageComponent()) return;
		const [, action, rawId] = i.customId.split(':');
		if (action === 'open' && i.isButton()) {
			const id = parseId(rawId);
			if (id !== null) await openTicket(i as ButtonInteraction, ctx, id);
			return;
		}
		if (action === 'menu' && i.isStringSelectMenu()) {
			const id = parseId(i.values[0]);
			if (id !== null) {
				await openTicket(i as StringSelectMenuInteraction, ctx, id);
			}
			return;
		}
		// Task 5 routes ticket:claim:<id>, ticket:close:<id> and
		// ticket:close-confirm:<id> here.
	},
};

export const ticketsModule: Module = {
	name: 'tickets',
	commands: [ticketsCommand],
	components: [ticketComponents],
};
