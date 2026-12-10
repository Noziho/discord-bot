import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../../core/module.js';
import { COMMAND_ACCESS } from '../../../core/permissions.js';
import { sanctionMember } from '../discord.js';

export const kickCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('kick')
		.setDescription('Kick a member')
		.setContexts(InteractionContextType.Guild)
		.addUserOption((o) =>
			o
				.setName('member')
				.setDescription('The member to kick')
				.setRequired(true),
		)
		.addStringOption((o) =>
			o.setName('reason').setDescription('Reason').setMaxLength(1000),
		),
	access: COMMAND_ACCESS.kick,
	async execute(i, ctx) {
		await sanctionMember(i, ctx, {
			type: 'kick',
			verb: 'kicked',
			user: i.options.getUser('member', true),
			reason: i.options.getString('reason'),
			botPermission: COMMAND_ACCESS.kick?.native,
			requireMember: true,
			apply: async (auditReason, member) => {
				await member?.kick(auditReason);
			},
		});
	},
};
