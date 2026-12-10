import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../../core/module.js';
import { COMMAND_ACCESS } from '../../../core/permissions.js';
import { sanctionMember } from '../discord.js';

export const banCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('ban')
		.setDescription('Ban a member (or a user by ID)')
		.setContexts(InteractionContextType.Guild)
		.addUserOption((o) =>
			o.setName('member').setDescription('The user to ban').setRequired(true),
		)
		.addStringOption((o) =>
			o.setName('reason').setDescription('Reason').setMaxLength(1000),
		)
		.addIntegerOption((o) =>
			o
				.setName('delete_days')
				.setDescription('Days of messages to delete (0-7)')
				.setMinValue(0)
				.setMaxValue(7),
		),
	access: COMMAND_ACCESS.ban,
	async execute(i, ctx) {
		const user = i.options.getUser('member', true);
		const days = i.options.getInteger('delete_days') ?? 0;
		await sanctionMember(i, ctx, {
			type: 'ban',
			verb: 'banned',
			user,
			reason: i.options.getString('reason'),
			botPermission: COMMAND_ACCESS.ban?.native,
			requireMember: false,
			apply: async (auditReason, _member, guild) => {
				await guild.members.ban(user.id, {
					reason: auditReason,
					deleteMessageSeconds: days * 86_400,
				});
			},
		});
	},
};
