import {
	ChannelType,
	type ChatInputCommandInteraction,
	InteractionContextType,
	MessageFlags,
	type Role,
	SlashCommandBuilder,
	type SlashCommandSubcommandBuilder,
} from 'discord.js';
import { infoEmbed, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { Module, SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import {
	addRole,
	getGuildConfig,
	removeRole,
	updateGuildConfig,
} from '../../db/guild-config.js';
import { formatConfig } from './format.js';

const CHANNEL_TYPES = [
	ChannelType.GuildText,
	ChannelType.GuildAnnouncement,
] as const;

const channelSub = (sub: SlashCommandSubcommandBuilder, description: string) =>
	sub
		.setName('channel')
		.setDescription(description)
		.addChannelOption((o) =>
			o
				.setName('channel')
				.setDescription('The channel to use')
				.addChannelTypes(...CHANNEL_TYPES)
				.setRequired(true),
		);

const roleSub = (
	sub: SlashCommandSubcommandBuilder,
	name: string,
	description: string,
) =>
	sub
		.setName(name)
		.setDescription(description)
		.addRoleOption((o) =>
			o.setName('role').setDescription('The role').setRequired(true),
		);

const data = new SlashCommandBuilder()
	.setName('config')
	.setDescription('Configure the bot for this server')
	.setContexts(InteractionContextType.Guild)
	.addSubcommandGroup((g) =>
		g
			.setName('logs')
			.setDescription('General log channel')
			.addSubcommand((s) => channelSub(s, 'Set the log channel')),
	)
	.addSubcommandGroup((g) =>
		g
			.setName('modlogs')
			.setDescription('Moderation log channel')
			.addSubcommand((s) => channelSub(s, 'Set the moderation log channel')),
	)
	.addSubcommandGroup((g) =>
		g
			.setName('reports')
			.setDescription('Reports channel')
			.addSubcommand((s) => channelSub(s, 'Set the reports channel')),
	)
	.addSubcommandGroup((g) =>
		g
			.setName('modroles')
			.setDescription('Moderator roles')
			.addSubcommand((s) => roleSub(s, 'add', 'Add a moderator role'))
			.addSubcommand((s) => roleSub(s, 'remove', 'Remove a moderator role')),
	)
	.addSubcommandGroup((g) =>
		g
			.setName('adminroles')
			.setDescription('Admin roles')
			.addSubcommand((s) => roleSub(s, 'add', 'Add an admin role'))
			.addSubcommand((s) => roleSub(s, 'remove', 'Remove an admin role')),
	)
	.addSubcommandGroup((g) =>
		g
			.setName('dm')
			.setDescription('Direct messages to sanctioned members')
			.addSubcommand((s) =>
				s.setName('enable').setDescription('Enable DMs on sanction'),
			)
			.addSubcommand((s) =>
				s.setName('disable').setDescription('Disable DMs on sanction'),
			),
	)
	.addSubcommand((s) =>
		s.setName('view').setDescription('Show the current configuration'),
	);

function assertUsableRole(role: Role, guildId: string): void {
	if (role.id === guildId || role.managed) {
		throw new UserError("You can't use this role.");
	}
}

async function execute(
	i: ChatInputCommandInteraction,
	ctx: Parameters<SlashCommand['execute']>[1],
): Promise<void> {
	const guildId = i.guildId;
	if (!guildId) throw new UserError('This command only works in a server.');
	const group = i.options.getSubcommandGroup(false);
	const sub = i.options.getSubcommand();
	const reply = (embed: ReturnType<typeof successEmbed>) =>
		i.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });

	if (group === null && sub === 'view') {
		await reply(infoEmbed(formatConfig(getGuildConfig(ctx.db, guildId))));
		return;
	}

	switch (group) {
		case 'logs':
		case 'modlogs':
		case 'reports': {
			const channel = i.options.getChannel('channel', true);
			const [field, label] =
				group === 'logs'
					? (['logChannelId', 'Log channel'] as const)
					: group === 'modlogs'
						? (['modLogChannelId', 'Moderation log channel'] as const)
						: (['reportChannelId', 'Reports channel'] as const);
			updateGuildConfig(ctx.db, guildId, { [field]: channel.id });
			await reply(successEmbed(`${label} set to <#${channel.id}>`));
			return;
		}
		case 'modroles':
		case 'adminroles': {
			const list = group === 'modroles' ? 'mod' : 'admin';
			const label = group === 'modroles' ? 'Moderator' : 'Admin';
			const role = i.options.getRole('role', true);
			if (sub === 'add') {
				assertUsableRole(role as Role, guildId);
				addRole(ctx.db, guildId, list, role.id);
				await reply(successEmbed(`${label} role added: <@&${role.id}>`));
			} else {
				removeRole(ctx.db, guildId, list, role.id);
				await reply(successEmbed(`${label} role removed: <@&${role.id}>`));
			}
			return;
		}
		case 'dm': {
			const enabled = sub === 'enable';
			updateGuildConfig(ctx.db, guildId, { dmOnSanction: enabled });
			await reply(
				successEmbed(`DMs on sanction ${enabled ? 'enabled' : 'disabled'}`),
			);
			return;
		}
		default:
			throw new UserError('Unknown subcommand.');
	}
}

const configCommand: SlashCommand = {
	data,
	access: COMMAND_ACCESS.config,
	execute,
};

export const configModule: Module = {
	name: 'config',
	commands: [configCommand],
};
