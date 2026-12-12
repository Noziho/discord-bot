import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { UserError } from '../../../core/errors.js';
import type { SlashCommand } from '../../../core/module.js';
import { COMMAND_ACCESS } from '../../../core/permissions.js';
import { deactivateWarning, getCase } from '../../../db/mod-cases.js';
import {
	buildHierarchy,
	ensureDeferred,
	fetchMember,
	postCaseToModLog,
	replyCase,
	requireGuildContext,
} from '../discord.js';
import { runSanction } from '../sanction.js';

const NO_WARNING = 'No active warning with this case number.';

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
		await ensureDeferred(i);
		const g = await requireGuildContext(i);
		const caseNumber = i.options.getInteger('case', true);
		const warn = getCase(ctx.db, g.guild.id, caseNumber);
		if (warn?.type !== 'warn' || !warn.active || !warn.targetId) {
			throw new UserError(NO_WARNING);
		}
		const targetId = warn.targetId;
		const member = await fetchMember(g.guild, targetId);
		const created = await runSanction(
			ctx.db,
			{
				guildId: g.guild.id,
				type: 'unwarn',
				targetId,
				moderatorId: i.user.id,
				reason: i.options.getString('reason'),
				hierarchy: member ? buildHierarchy(g, member) : null,
				dmOnSanction: false,
				ownerId: g.guild.ownerId,
			},
			{
				sendDm: async () => {},
				apply: async () => {
					if (!deactivateWarning(ctx.db, g.guild.id, caseNumber)) {
						throw new UserError(NO_WARNING);
					}
				},
				logCase: (c) => postCaseToModLog(ctx, g.guild, c),
			},
		);
		await replyCase(
			i,
			created,
			targetId,
			`unwarned (warning #${caseNumber} removed)`,
		);
	},
};
