import {
	InteractionContextType,
	MessageFlags,
	SlashCommandBuilder,
} from 'discord.js';
import { infoEmbed, successEmbed } from '../../core/embeds.js';
import { parseEmojiInput } from '../../core/emoji.js';
import { UserError } from '../../core/errors.js';
import type { SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { truncate } from '../../core/text.js';
import { autoresponseModes } from '../../db/schema.js';
import {
	addAutoresponse,
	listAutoresponses,
	removeAutoresponse,
} from './store.js';

export const autoresponseCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('autoresponse')
		.setDescription('Manage automatic replies to messages')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s
				.setName('add')
				.setDescription('Add an auto-response')
				.addStringOption((o) =>
					o
						.setName('trigger')
						.setDescription('Text to look for')
						.setMinLength(1)
						.setMaxLength(100)
						.setRequired(true),
				)
				.addStringOption((o) =>
					o
						.setName('mode')
						.setDescription('How the text is matched')
						.addChoices(
							...autoresponseModes.map((m) => ({ name: m, value: m })),
						)
						.setRequired(true),
				)
				.addStringOption((o) =>
					o
						.setName('response')
						.setDescription('Message to send ({user} and {server} work)')
						.setMinLength(1)
						.setMaxLength(2000),
				)
				.addStringOption((o) =>
					o.setName('reaction').setDescription('Emoji to react with'),
				),
		)
		.addSubcommand((s) =>
			s.setName('list').setDescription('List the auto-responses'),
		)
		.addSubcommand((s) =>
			s
				.setName('remove')
				.setDescription('Remove an auto-response')
				.addIntegerOption((o) =>
					o
						.setName('id')
						.setDescription('Auto-response number')
						.setMinValue(1)
						.setRequired(true),
				),
		),
	access: COMMAND_ACCESS.autoresponse as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		if (!i.guildId) throw new UserError('This command only works in a server.');
		const sub = i.options.getSubcommand();
		let embed: ReturnType<typeof successEmbed>;
		if (sub === 'add') {
			const response = i.options.getString('response');
			const reactionInput = i.options.getString('reaction');
			if (!response === !reactionInput) {
				throw new UserError('Give either a response or a reaction.');
			}
			let reaction: string | null = null;
			if (reactionInput) {
				const parsed = parseEmojiInput(reactionInput);
				if (!parsed) throw new UserError('Invalid emoji.');
				reaction = parsed.value;
			}
			const trigger = i.options.getString('trigger', true).trim();
			if (!trigger) throw new UserError('The trigger cannot be blank.');
			const id = addAutoresponse(ctx.db, {
				guildId: i.guildId,
				trigger,
				mode: i.options.getString(
					'mode',
					true,
				) as (typeof autoresponseModes)[number],
				response,
				reaction,
			});
			embed = successEmbed(`Auto-response #${id} added.`);
		} else if (sub === 'list') {
			const rows = listAutoresponses(ctx.db, i.guildId);
			embed = infoEmbed(
				rows.length === 0
					? 'No auto-responses yet.'
					: truncate(
							rows
								.map((r) =>
									truncate(
										`\`#${r.id}\` · ${r.mode} · "${r.trigger}" → ${r.response ?? r.reaction}`,
										79,
									),
								)
								.join('\n'),
							4000,
						),
			);
		} else {
			const id = i.options.getInteger('id', true);
			if (!removeAutoresponse(ctx.db, i.guildId, id)) {
				throw new UserError('Auto-response not found.');
			}
			embed = successEmbed(`Auto-response #${id} removed.`);
		}
		await i.reply({
			embeds: [embed],
			flags: MessageFlags.Ephemeral,
			allowedMentions: { parse: [] },
		});
	},
};
