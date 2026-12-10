import {
	version as discordJsVersion,
	EmbedBuilder,
	InteractionContextType,
	SlashCommandBuilder,
} from 'discord.js';
import { COLORS } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { Module, SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { botInfoEmbed, serverInfoEmbed, userInfoEmbed } from './format.js';

const userCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('user')
		.setDescription('Show information about a user')
		.setContexts(InteractionContextType.Guild)
		.addUserOption((o) =>
			o.setName('member').setDescription('The user (default: you)'),
		),
	access: COMMAND_ACCESS.user,
	async execute(i) {
		const guild = i.guild;
		if (!guild) throw new UserError('This command only works in a server.');
		const user = i.options.getUser('member') ?? i.user;
		const member = await guild.members.fetch(user.id).catch(() => null);
		const embed = userInfoEmbed(
			{
				id: user.id,
				tag: user.tag,
				avatarUrl: (member ?? user).displayAvatarURL({ size: 1024 }),
				createdAt: user.createdAt,
				bot: user.bot,
			},
			member
				? {
						joinedAt: member.joinedAt,
						nickname: member.nickname,
						roleIds: [...member.roles.cache.keys()].filter(
							(id) => id !== guild.id,
						),
					}
				: null,
			new Date(),
		);
		await i.reply({ embeds: [embed] });
	},
};

const avatarCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('avatar')
		.setDescription("Show a user's avatar")
		.setContexts(InteractionContextType.Guild)
		.addUserOption((o) =>
			o.setName('member').setDescription('The user (default: you)'),
		),
	access: COMMAND_ACCESS.avatar,
	async execute(i) {
		const guild = i.guild;
		if (!guild) throw new UserError('This command only works in a server.');
		const user = i.options.getUser('member') ?? i.user;
		const member = await guild.members.fetch(user.id).catch(() => null);
		// Server avatar when set, otherwise the global one.
		const url = (member ?? user).displayAvatarURL({ size: 1024 });
		await i.reply({
			embeds: [
				new EmbedBuilder()
					.setColor(COLORS.info)
					.setTitle(`${user.tag}'s avatar`)
					.setImage(url),
			],
		});
	},
};

const serverCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('server')
		.setDescription('Show information about this server')
		.setContexts(InteractionContextType.Guild),
	access: COMMAND_ACCESS.server,
	async execute(i) {
		const guild = i.guild;
		if (!guild) throw new UserError('This command only works in a server.');
		await i.reply({
			embeds: [
				serverInfoEmbed({
					name: guild.name,
					id: guild.id,
					iconUrl: guild.iconURL({ size: 256 }),
					ownerId: guild.ownerId,
					createdAt: guild.createdAt,
					memberCount: guild.memberCount,
					channelCount: guild.channels.cache.filter((c) => !c.isThread()).size,
					roleCount: guild.roles.cache.filter((r) => r.id !== guild.id).size,
					boostCount: guild.premiumSubscriptionCount ?? 0,
					boostTier: guild.premiumTier,
				}),
			],
		});
	},
};

const pingCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('ping')
		.setDescription("Check the bot's latency")
		.setContexts(InteractionContextType.Guild),
	access: COMMAND_ACCESS.ping,
	async execute(i, ctx) {
		const sent = await i.reply({ content: 'Pinging…', withResponse: true });
		const latency = Math.max(
			0,
			sent.resource?.message?.createdTimestamp
				? sent.resource.message.createdTimestamp - i.createdTimestamp
				: Date.now() - i.createdTimestamp,
		);
		const api = ctx.client.ws.ping;
		await i.editReply(
			`Pong! Latency: ${latency} ms · API: ${api < 0 ? 'n/a' : `${api} ms`}`,
		);
	},
};

const botInfoCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('botinfo')
		.setDescription('Show information about the bot')
		.setContexts(InteractionContextType.Guild),
	access: COMMAND_ACCESS.botinfo,
	async execute(i, ctx) {
		await i.reply({
			embeds: [
				botInfoEmbed({
					tag: ctx.client.user?.tag ?? 'Bot',
					guildCount: ctx.client.guilds.cache.size,
					uptimeMs: ctx.client.uptime ?? 0,
					memoryMb: process.memoryUsage().rss / 1024 / 1024,
					nodeVersion: process.version,
					discordJsVersion,
				}),
			],
		});
	},
};

export const utilityModule: Module = {
	name: 'utility',
	commands: [
		userCommand,
		avatarCommand,
		serverCommand,
		pingCommand,
		botInfoCommand,
	],
};
