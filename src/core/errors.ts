import { MessageFlags, type RepliableInteraction } from 'discord.js';
import { errorEmbed } from './embeds.js';

/** Error whose message is shown as-is to the user. */
export class UserError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'UserError';
	}
}

export async function replyError(
	i: RepliableInteraction,
	message: string,
): Promise<void> {
	const payload = {
		embeds: [errorEmbed(message)],
		flags: MessageFlags.Ephemeral,
	} as const;
	if (i.replied || i.deferred) {
		await i.followUp(payload);
	} else {
		await i.reply(payload);
	}
}
