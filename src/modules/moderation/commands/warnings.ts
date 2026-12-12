import {
	InteractionContextType,
	MessageFlags,
	SlashCommandBuilder,
} from 'discord.js';
import { infoEmbed } from '../../../core/embeds.js';
import { UserError } from '../../../core/errors.js';
import type { SlashCommand } from '../../../core/module.js';
import { COMMAND_ACCESS } from '../../../core/permissions.js';
import { truncate } from '../../../core/text.js';
import { listActiveWarnings } from '../../../db/mod-cases.js';

export const warningsCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('warnings')
		.setDescription("List a member's active warnings")
		.setContexts(InteractionContextType.Guild)
		.addUserOption((o) =>
			o.setName('member').setDescription('The member').setRequired(true),
		),
	access: COMMAND_ACCESS.warnings,
	async execute(i, ctx) {
		if (!i.guildId) throw new UserError('This command only works in a server.');
		const user = i.options.getUser('member', true);
		const warns = listActiveWarnings(ctx.db, i.guildId, user.id);
		const text =
			warns.length === 0
				? 'No active warnings.'
				: warns
						.map(
							(w) =>
								`#${w.caseNumber} — <t:${Math.floor(w.createdAt.getTime() / 1000)}:d> — ${truncate(w.reason ?? 'No reason provided', 200)}`,
						)
						.join('\n');
		await i.reply({
			embeds: [infoEmbed(truncate(text, 4096))],
			flags: MessageFlags.Ephemeral,
		});
	},
};
