import { loadImage } from '@napi-rs/canvas';
import {
	ChannelType,
	type ChatInputCommandInteraction,
	EmbedBuilder,
	type Guild,
	InteractionContextType,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder,
	type SlashCommandSubcommandBuilder,
	type SlashCommandSubcommandGroupBuilder,
} from 'discord.js';
import { fetchImage } from '../../core/canvas/fetch-image.js';
import { COLORS, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext, SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import {
	DANGEROUS_ROLE_PERMISSIONS,
	NOT_YOUR_PERMISSIONS,
} from '../../core/role-safety.js';
import {
	addAutorole,
	getGreetingConfig,
	removeAutorole,
	updateGreetingConfig,
} from '../../db/greeting-config.js';
import { buildGreeting, type GreetingKind } from './greeting.js';
import {
	cleanImageUrl,
	cleanTemplate,
	MAX_TEMPLATE_LENGTH,
	MAX_URL_LENGTH,
} from './input.js';
import { renderTemplate } from './template.js';

const CANNOT_SEND = "I can't send messages in that channel.";
const SEND_PERMS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
];
const MAX_BACKGROUND_SIDE = 4096;

const LABELS: Record<GreetingKind, string> = {
	welcome: 'Welcome',
	goodbye: 'Goodbye',
	boost: 'Boost',
};

const CHANNEL_TYPES = [
	ChannelType.GuildText,
	ChannelType.GuildAnnouncement,
] as const;

function requireGuild(i: { guild: Guild | null }): Guild {
	if (!i.guild) throw new UserError('This command only works in a server.');
	return i.guild;
}

async function replyOk(
	i: ChatInputCommandInteraction,
	text: string,
): Promise<void> {
	const payload = {
		embeds: [successEmbed(text)],
		flags: MessageFlags.Ephemeral,
	} as const;
	if (i.deferred || i.replied) {
		await i.editReply({ embeds: payload.embeds });
	} else {
		await i.reply(payload);
	}
}

function addChannel(s: SlashCommandSubcommandBuilder, what: string) {
	return s
		.setDescription(`Set the ${what} channel (omit to disable)`)
		.addChannelOption((o) =>
			o
				.setName('channel')
				.setDescription('Text or announcement channel')
				.addChannelTypes(...CHANNEL_TYPES),
		);
}

function addMessage(s: SlashCommandSubcommandBuilder) {
	return s
		.setDescription(
			'Set the message ({user} {username} {server} {count} are available)',
		)
		.addStringOption((o) =>
			o
				.setName('text')
				.setDescription('The message template')
				.setMinLength(1)
				.setMaxLength(MAX_TEMPLATE_LENGTH)
				.setRequired(true),
		);
}

function addTest(s: SlashCommandSubcommandBuilder) {
	return s.setDescription('Preview the message (only you can see it)');
}

function imageGroup(g: SlashCommandSubcommandGroupBuilder) {
	return g
		.setDescription('Attach a generated image to the message')
		.addSubcommand((s) =>
			s.setName('enable').setDescription('Enable the image'),
		)
		.addSubcommand((s) =>
			s.setName('disable').setDescription('Disable the image'),
		);
}

function addBackground(s: SlashCommandSubcommandBuilder) {
	return s
		.setDescription('Set the image background (omit to reset)')
		.addStringOption((o) =>
			o
				.setName('url')
				.setDescription('Direct http(s) link to an image')
				.setMaxLength(MAX_URL_LENGTH),
		);
}

async function setChannel(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
	kind: GreetingKind,
): Promise<void> {
	const label = LABELS[kind];
	const picked = i.options.getChannel('channel', false, CHANNEL_TYPES);
	if (!picked) {
		updateGreetingConfig(ctx.db, guild.id, { [`${kind}ChannelId`]: null });
		await replyOk(i, `${label} messages disabled.`);
		return;
	}
	const channel = await guild.channels.fetch(picked.id).catch(() => null);
	const me = guild.members.me ?? (await guild.members.fetchMe());
	const perms = channel?.permissionsFor(me);
	if (!perms || !SEND_PERMS.every((f) => perms.has(f))) {
		throw new UserError(CANNOT_SEND);
	}
	updateGreetingConfig(ctx.db, guild.id, {
		[`${kind}ChannelId`]: picked.id,
	});
	await replyOk(i, `${label} channel set to <#${picked.id}>.`);
}

async function setBackground(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guildId: string,
	kind: 'welcome' | 'goodbye',
): Promise<void> {
	const raw = i.options.getString('url');
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	if (raw === null) {
		updateGreetingConfig(ctx.db, guildId, { [`${kind}Background`]: null });
		await replyOk(i, 'Background reset to the default color.');
		return;
	}
	const url = cleanImageUrl(raw);
	const buffer = await fetchImage(url);
	const image = buffer ? await loadImage(buffer).catch(() => null) : null;
	if (
		!image ||
		image.width > MAX_BACKGROUND_SIDE ||
		image.height > MAX_BACKGROUND_SIDE
	) {
		throw new UserError('I could not load that image.');
	}
	updateGreetingConfig(ctx.db, guildId, { [`${kind}Background`]: url });
	await replyOk(i, 'Background updated.');
}

async function runTest(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
	kind: GreetingKind,
): Promise<void> {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const cfg = getGreetingConfig(ctx.db, guild.id);
	const target = {
		userId: i.user.id,
		username: i.user.username,
		server: guild.name,
		count: guild.memberCount,
		avatarUrl: i.user.displayAvatarURL({ extension: 'png', size: 256 }),
	};
	const payload = await buildGreeting(kind, cfg, target);
	const channelId = cfg[`${kind}ChannelId`];
	if (!channelId) {
		payload.content = `${payload.content.slice(0, 1900)}\n\nNote: no channel is set, so nothing will be sent.`;
	}
	const embeds: EmbedBuilder[] = [];
	if (kind === 'welcome' && cfg.welcomeDm) {
		embeds.push(
			new EmbedBuilder()
				.setColor(COLORS.info)
				.setTitle('DM preview')
				.setDescription(renderTemplate(cfg.welcomeDm, target)),
		);
	}
	await i.editReply({
		content: payload.content,
		files: payload.files,
		embeds,
		allowedMentions: { users: [] },
	});
}

async function handleGreeting(
	kind: 'welcome' | 'goodbye',
	i: ChatInputCommandInteraction,
	ctx: BotContext,
): Promise<boolean> {
	const guild = requireGuild(i);
	const label = LABELS[kind];
	const group = i.options.getSubcommandGroup(false);
	const sub = i.options.getSubcommand();
	if (group === 'image') {
		const enabled = sub === 'enable';
		updateGreetingConfig(ctx.db, guild.id, { [`${kind}Image`]: enabled });
		await replyOk(i, `${label} image ${enabled ? 'enabled' : 'disabled'}.`);
		return true;
	}
	if (sub === 'background') {
		await setBackground(i, ctx, guild.id, kind);
		return true;
	}
	return false;
}

async function handleCommon(
	kind: GreetingKind,
	i: ChatInputCommandInteraction,
	ctx: BotContext,
): Promise<boolean> {
	const guild = requireGuild(i);
	const sub = i.options.getSubcommand();
	if (sub === 'channel') {
		await setChannel(i, ctx, guild, kind);
	} else if (sub === 'message') {
		const text = cleanTemplate(i.options.getString('text', true));
		updateGreetingConfig(ctx.db, guild.id, { [`${kind}Message`]: text });
		await replyOk(i, `${LABELS[kind]} message updated.`);
	} else if (sub === 'test') {
		await runTest(i, ctx, guild, kind);
	} else {
		return false;
	}
	return true;
}

async function handleAutorole(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
	sub: string,
): Promise<void> {
	const role = i.options.getRole('role', true);
	if (sub === 'remove') {
		const removed = removeAutorole(ctx.db, guild.id, role.id);
		if (!removed) throw new UserError('That role is not an auto role.');
		await replyOk(i, `Auto role removed: <@&${role.id}>.`);
		return;
	}
	const me = guild.members.me ?? (await guild.members.fetchMe());
	if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
		throw new UserError('I need the Manage Roles permission.');
	}
	const full =
		guild.roles.cache.get(role.id) ?? (await guild.roles.fetch(role.id));
	if (!full || full.id === guild.id || full.managed) {
		throw new UserError("This role can't be given automatically.");
	}
	if (full.position >= me.roles.highest.position) {
		throw new UserError('This role is above my highest role.');
	}
	if (full.permissions.bitfield & DANGEROUS_ROLE_PERMISSIONS) {
		throw new UserError(
			"This role has dangerous permissions and can't be given automatically.",
		);
	}
	const caller = await guild.members.fetch(i.user.id);
	if (
		guild.ownerId !== i.user.id &&
		full.position >= caller.roles.highest.position
	) {
		throw new UserError('This role is equal to or above your highest role.');
	}
	if (
		guild.ownerId !== i.user.id &&
		!caller.permissions.has(PermissionFlagsBits.Administrator) &&
		(full.permissions.bitfield & ~caller.permissions.bitfield) !== 0n
	) {
		throw new UserError(NOT_YOUR_PERMISSIONS);
	}
	// Forget roles that were deleted from the server.
	for (const id of getGreetingConfig(ctx.db, guild.id).autoroleIds) {
		if (!guild.roles.cache.has(id)) removeAutorole(ctx.db, guild.id, id);
	}
	addAutorole(ctx.db, guild.id, role.id);
	await replyOk(i, `Auto role added: <@&${role.id}>.`);
}

const welcomeCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('welcome')
		.setDescription('Configure welcome messages')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) => addChannel(s.setName('channel'), 'welcome'))
		.addSubcommand((s) => addMessage(s.setName('message')))
		.addSubcommandGroup((g) => imageGroup(g.setName('image')))
		.addSubcommand((s) => addBackground(s.setName('background')))
		.addSubcommandGroup((g) =>
			g
				.setName('autorole')
				.setDescription('Roles given to new members')
				.addSubcommand((s) =>
					s
						.setName('add')
						.setDescription('Give a role to every new member')
						.addRoleOption((o) =>
							o.setName('role').setDescription('The role').setRequired(true),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('remove')
						.setDescription('Stop giving a role to new members')
						.addRoleOption((o) =>
							o.setName('role').setDescription('The role').setRequired(true),
						),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('dm')
				.setDescription('Set the private message sent to new members')
				.addStringOption((o) =>
					o
						.setName('message')
						.setDescription('The message template (omit to disable)')
						.setMinLength(1)
						.setMaxLength(MAX_TEMPLATE_LENGTH),
				),
		)
		.addSubcommand((s) => addTest(s.setName('test'))),
	access: COMMAND_ACCESS.welcome as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		if (await handleCommon('welcome', i, ctx)) return;
		if (await handleGreeting('welcome', i, ctx)) return;
		const guild = requireGuild(i);
		const group = i.options.getSubcommandGroup(false);
		const sub = i.options.getSubcommand();
		if (group === 'autorole') {
			await handleAutorole(i, ctx, guild, sub);
		} else if (sub === 'dm') {
			const raw = i.options.getString('message');
			if (raw === null) {
				updateGreetingConfig(ctx.db, guild.id, { welcomeDm: null });
				await replyOk(i, 'Welcome DM disabled.');
			} else {
				updateGreetingConfig(ctx.db, guild.id, {
					welcomeDm: cleanTemplate(raw),
				});
				await replyOk(i, 'Welcome DM updated.');
			}
		}
	},
};

const goodbyeCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('goodbye')
		.setDescription('Configure goodbye messages')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) => addChannel(s.setName('channel'), 'goodbye'))
		.addSubcommand((s) => addMessage(s.setName('message')))
		.addSubcommandGroup((g) => imageGroup(g.setName('image')))
		.addSubcommand((s) => addBackground(s.setName('background')))
		.addSubcommand((s) => addTest(s.setName('test'))),
	access: COMMAND_ACCESS.goodbye as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		if (await handleCommon('goodbye', i, ctx)) return;
		await handleGreeting('goodbye', i, ctx);
	},
};

const boostCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('boost')
		.setDescription('Configure boost thank-you messages')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) => addChannel(s.setName('channel'), 'boost'))
		.addSubcommand((s) => addMessage(s.setName('message')))
		.addSubcommand((s) => addTest(s.setName('test'))),
	access: COMMAND_ACCESS.boost as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		await handleCommon('boost', i, ctx);
	},
};

export const welcomeCommands: SlashCommand[] = [
	welcomeCommand,
	goodbyeCommand,
	boostCommand,
];
