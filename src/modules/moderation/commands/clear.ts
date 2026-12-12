import {
	InteractionContextType,
	MessageFlags,
	SlashCommandBuilder,
} from 'discord.js';
import { successEmbed } from '../../../core/embeds.js';
import { UserError } from '../../../core/errors.js';
import type { SlashCommand } from '../../../core/module.js';
import { COMMAND_ACCESS } from '../../../core/permissions.js';
import { createCase } from '../../../db/mod-cases.js';
import {
	assertBotPermission,
	postCaseToModLog,
	requireGuildContext,
} from '../discord.js';

export const clearCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('clear')
		.setDescription('Delete recent messages in this channel')
		.setContexts(InteractionContextType.Guild)
		.addIntegerOption((o) =>
			o
				.setName('amount')
				.setDescription('Number of messages (1-100)')
				.setMinValue(1)
				.setMaxValue(100)
				.setRequired(true),
		)
		.addUserOption((o) =>
			o.setName('member').setDescription('Only delete this member’s messages'),
		),
	access: COMMAND_ACCESS.clear,
	async execute(i, ctx) {
		const g = await requireGuildContext(i);
		const channel = i.channel;
		if (!channel || !('bulkDelete' in channel)) {
			throw new UserError("I can't delete messages in this channel.");
		}
		const native = COMMAND_ACCESS.clear?.native as bigint;
		assertBotPermission(channel.permissionsFor(g.me), native);
		const amount = i.options.getInteger('amount', true);
		const user = i.options.getUser('member');

		await i.deferReply({ flags: MessageFlags.Ephemeral });
		let deleted: number;
		if (user) {
			const recent = await channel.messages.fetch({ limit: 100 });
			const ids = [...recent.filter((m) => m.author.id === user.id).values()]
				.slice(0, amount)
				.map((m) => m.id);
			deleted = ids.length ? (await channel.bulkDelete(ids, true)).size : 0;
		} else {
			deleted = (await channel.bulkDelete(amount, true)).size;
		}

		if (deleted === 0) {
			await i.editReply({
				embeds: [
					successEmbed(
						'No messages were deleted (messages older than 14 days cannot be bulk deleted).',
					),
				],
			});
			return;
		}
		const created = createCase(ctx.db, {
			guildId: g.guild.id,
			type: 'clear',
			targetId: user?.id ?? null,
			moderatorId: i.user.id,
			reason: `${deleted} message${deleted === 1 ? '' : 's'} deleted`,
		});
		await postCaseToModLog(ctx, g.guild, created).catch(() => {});
		await i.editReply({
			embeds: [
				successEmbed(
					`Case #${created.caseNumber}: ${deleted} message${deleted === 1 ? '' : 's'} deleted.`,
				),
			],
		});
	},
};
