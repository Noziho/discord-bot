import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { UserError } from '../../../core/errors.js';
import type { SlashCommand } from '../../../core/module.js';
import { COMMAND_ACCESS } from '../../../core/permissions.js';
import { deactivateWarning } from '../cases.js';
import { postCaseToModLog, replyCase } from '../discord.js';
import { runSanction } from '../sanction.js';

export const unwarnCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('unwarn')
		.setDescription('Remove a warning')
		.setContexts(InteractionContextType.Guild)
		.addIntegerOption((o) =>
			o
				.setName('case')
				.setDescription('Case number of the warning')
				.setMinValue(1)
				.setRequired(true),
		)
		.addStringOption((o) =>
			o.setName('reason').setDescription('Reason').setMaxLength(1000),
		),
	access: COMMAND_ACCESS.unwarn,
	async execute(i, ctx) {
		const guild = i.guild;
		if (!guild) throw new UserError('This command only works in a server.');
		const warn = deactivateWarning(
			ctx.db,
			guild.id,
			i.options.getInteger('case', true),
		);
		if (!warn?.targetId) {
			throw new UserError('No active warning with this case number.');
		}
		const created = await runSanction(
			ctx.db,
			{
				guildId: guild.id,
				type: 'unwarn',
				targetId: warn.targetId,
				moderatorId: i.user.id,
				reason: i.options.getString('reason'),
				hierarchy: null,
				dmOnSanction: false,
			},
			{
				sendDm: async () => {},
				apply: async () => {},
				logCase: (c) => postCaseToModLog(ctx, guild, c),
			},
		);
		await replyCase(
			i,
			created,
			warn.targetId,
			`unwarned (warning #${warn.caseNumber} removed)`,
		);
	},
};
