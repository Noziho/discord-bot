import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../../core/module.js';
import { COMMAND_ACCESS } from '../../../core/permissions.js';
import { sanctionMember } from '../discord.js';

export const untimeoutCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('untimeout')
		.setDescription("Remove a member's timeout")
		.setContexts(InteractionContextType.Guild)
		.addUserOption((o) =>
			o.setName('member').setDescription('The member').setRequired(true),
		)
		.addStringOption((o) =>
			o.setName('reason').setDescription('Reason').setMaxLength(1000),
		),
	access: COMMAND_ACCESS.untimeout,
	async execute(i, ctx) {
		await sanctionMember(i, ctx, {
			type: 'untimeout',
			verb: 'released from timeout',
			user: i.options.getUser('member', true),
			reason: i.options.getString('reason'),
			botPermission: COMMAND_ACCESS.untimeout?.native,
			requireMember: true,
			sendDm: false,
			apply: async (auditReason, member) => {
				await member?.timeout(null, auditReason);
			},
		});
	},
};
