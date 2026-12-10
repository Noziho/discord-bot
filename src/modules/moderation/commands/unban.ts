import {
	DiscordAPIError,
	InteractionContextType,
	SlashCommandBuilder,
} from 'discord.js';
import { UserError } from '../../../core/errors.js';
import type { SlashCommand } from '../../../core/module.js';
import { COMMAND_ACCESS } from '../../../core/permissions.js';
import {
	assertBotPermission,
	ensureDeferred,
	requireGuildContext,
	sanctionMember,
} from '../discord.js';

const UNKNOWN_BAN = 10026;

export const unbanCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('unban')
		.setDescription('Unban a user')
		.setContexts(InteractionContextType.Guild)
		.addUserOption((o) =>
			o.setName('member').setDescription('The user to unban').setRequired(true),
		)
		.addStringOption((o) =>
			o.setName('reason').setDescription('Reason').setMaxLength(1000),
		),
	access: COMMAND_ACCESS.unban,
	async execute(i, ctx) {
		const user = i.options.getUser('member', true);
		const guild = i.guild;
		if (!guild) throw new UserError('This command only works in a server.');
		await ensureDeferred(i);
		const g = await requireGuildContext(i);
		assertBotPermission(
			g.me.permissions,
			COMMAND_ACCESS.unban?.native as bigint,
		);
		try {
			await guild.bans.fetch(user.id);
		} catch (error) {
			if (error instanceof DiscordAPIError && error.code === UNKNOWN_BAN) {
				throw new UserError('This user is not banned.');
			}
			throw error;
		}
		await sanctionMember(i, ctx, {
			type: 'unban',
			verb: 'unbanned',
			user,
			reason: i.options.getString('reason'),
			botPermission: COMMAND_ACCESS.unban?.native,
			requireMember: false,
			sendDm: false,
			apply: async (auditReason) => {
				await guild.members.unban(user.id, auditReason);
			},
		});
	},
};
