import { InteractionContextType, SlashCommandBuilder } from 'discord.js';
import { MAX_TIMEOUT_SECONDS, parseDuration } from '../../../core/duration.js';
import { UserError } from '../../../core/errors.js';
import type { SlashCommand } from '../../../core/module.js';
import { COMMAND_ACCESS } from '../../../core/permissions.js';
import { sanctionMember } from '../discord.js';

export const timeoutCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('timeout')
		.setDescription('Time out a member')
		.setContexts(InteractionContextType.Guild)
		.addUserOption((o) =>
			o
				.setName('member')
				.setDescription('The member to time out')
				.setRequired(true),
		)
		.addStringOption((o) =>
			o
				.setName('duration')
				.setDescription('Duration (e.g. 10m, 2h, 1d)')
				.setRequired(true),
		)
		.addStringOption((o) =>
			o.setName('reason').setDescription('Reason').setMaxLength(1000),
		),
	access: COMMAND_ACCESS.timeout,
	async execute(i, ctx) {
		const seconds = parseDuration(i.options.getString('duration', true));
		if (seconds === null) {
			throw new UserError('Invalid duration (e.g. 10m, 2h, 1d).');
		}
		if (seconds > MAX_TIMEOUT_SECONDS) {
			throw new UserError('Maximum duration is 28 days.');
		}
		await sanctionMember(i, ctx, {
			type: 'timeout',
			verb: 'timed out',
			user: i.options.getUser('member', true),
			reason: i.options.getString('reason'),
			durationSeconds: seconds,
			botPermission: COMMAND_ACCESS.timeout?.native,
			requireMember: true,
			apply: async (auditReason, member) => {
				await member?.timeout(seconds * 1000, auditReason);
			},
		});
	},
};
