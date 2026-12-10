import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../../core/module.js';
import { COMMAND_ACCESS } from '../../../core/permissions.js';
import { sanctionMember } from '../discord.js';

export const warnCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('warn')
		.setDescription('Warn a member')
		.setContexts(InteractionContextType.Guild)
		.addUserOption((o) =>
			o
				.setName('member')
				.setDescription('The member to warn')
				.setRequired(true),
		)
		.addStringOption((o) =>
			o
				.setName('reason')
				.setDescription('Reason')
				.setMaxLength(1000)
				.setRequired(true),
		),
	access: COMMAND_ACCESS.warn,
	async execute(i, ctx) {
		await sanctionMember(i, ctx, {
			type: 'warn',
			verb: 'warned',
			user: i.options.getUser('member', true),
			reason: i.options.getString('reason', true),
			requireMember: true,
			apply: async () => {},
		});
	},
};
