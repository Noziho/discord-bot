import {
	ActionRowBuilder,
	type ButtonInteraction,
	ChannelType,
	type ChatInputCommandInteraction,
	type Guild,
	type GuildBasedChannel,
	type GuildMember,
	type GuildTextBasedChannel,
	InteractionContextType,
	type Message,
	MessageFlags,
	ModalBuilder,
	type ModalSubmitInteraction,
	PermissionFlagsBits,
	SlashCommandBuilder,
	TextInputBuilder,
	TextInputStyle,
} from 'discord.js';
import { successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type {
	BotContext,
	ComponentHandler,
	Module,
	SlashCommand,
} from '../../core/module.js';
import { COMMAND_ACCESS, hasLevel } from '../../core/permissions.js';
import { actorFromInteraction } from '../../core/registry.js';
import { truncate } from '../../core/text.js';
import { getGuildConfig } from '../../db/guild-config.js';
import type { Db } from '../../db/index.js';
import {
	buildCustomEmbed,
	type EmbedFields,
	embedToFields,
	type MessageLink,
	parseMessageLink,
} from './builder.js';
import {
	addEmbedButton,
	buttonRow,
	getEmbedButton,
	isCustomEmbed,
	listEmbedButtons,
	MAX_BUTTONS_PER_MESSAGE,
	recordCustomEmbed,
	removeEmbedButton,
} from './buttons.js';

const NO_PERMISSION = "You don't have permission to use this command.";
const CANNOT_SEND = "I can't send messages in that channel.";
const NOT_FOUND = 'Message not found.';
const NOT_CUSTOM = 'I can only edit embeds created with /embed create.';
const NO_CHANNEL_ACCESS = "You can't access that channel.";

type FieldKey = keyof EmbedFields;

const FIELD_SPECS: {
	key: FieldKey;
	label: string;
	style: TextInputStyle;
	max: number;
	placeholder?: string;
}[] = [
	{ key: 'title', label: 'Title', style: TextInputStyle.Short, max: 256 },
	{
		key: 'description',
		label: 'Description',
		style: TextInputStyle.Paragraph,
		max: 4000,
	},
	{
		key: 'color',
		label: 'Color',
		style: TextInputStyle.Short,
		max: 7,
		placeholder: 'Hex color, e.g. #5865F2',
	},
	{
		key: 'image',
		label: 'Image URL',
		style: TextInputStyle.Short,
		max: 500,
	},
	{ key: 'footer', label: 'Footer', style: TextInputStyle.Short, max: 2048 },
];

/** Builds the embed form; values are prefilled only when non-empty. */
export function buildEmbedModal(
	customId: string,
	title: string,
	values: EmbedFields = {},
): ModalBuilder {
	const modal = new ModalBuilder().setCustomId(customId).setTitle(title);
	for (const spec of FIELD_SPECS) {
		const input = new TextInputBuilder()
			.setCustomId(spec.key)
			.setLabel(spec.label)
			.setStyle(spec.style)
			.setMaxLength(spec.max)
			.setRequired(false);
		if (spec.placeholder) input.setPlaceholder(spec.placeholder);
		const value = values[spec.key];
		if (value) input.setValue(truncate(value, spec.max));
		modal.addComponents(
			new ActionRowBuilder<TextInputBuilder>().addComponents(input),
		);
	}
	return modal;
}

/** Parses a message link and checks it targets the given guild. */
export function checkLinkTarget(link: string, guildId: string): MessageLink {
	const parsed = parseMessageLink(link);
	if (!parsed) throw new UserError('Invalid message link.');
	if (parsed.guildId !== guildId) {
		throw new UserError('That message is not in this server.');
	}
	return parsed;
}

function apiCode(err: unknown): number | string | undefined {
	const code = (err as { code?: unknown } | null)?.code;
	return typeof code === 'number' || typeof code === 'string'
		? code
		: undefined;
}

/** Maps Discord API errors to user-facing errors; rethrows unknown ones. */
function mapApiError(err: unknown): never {
	const code = apiCode(err);
	if (code === 10003 || code === 10008 || code === 'GuildChannelUnowned') {
		throw new UserError(NOT_FOUND);
	}
	if (code === 50083) throw new UserError('That thread is archived.');
	if (code === 50001 || code === 50013) throw new UserError(CANNOT_SEND);
	throw err;
}

async function getTextChannel(
	guild: Guild,
	channelId: string,
): Promise<GuildTextBasedChannel> {
	let channel: GuildBasedChannel | null;
	try {
		channel = await guild.channels.fetch(channelId);
	} catch (err) {
		return mapApiError(err);
	}
	if (!channel?.isTextBased()) throw new UserError(NOT_FOUND);
	return channel as GuildTextBasedChannel;
}

async function assertBotCan(
	guild: Guild,
	channel: GuildTextBasedChannel,
	flags: bigint[],
): Promise<void> {
	const me = guild.members.me ?? (await guild.members.fetchMe());
	const perms = channel.permissionsFor(me);
	if (!perms || !flags.every((f) => perms.has(f))) {
		throw new UserError(CANNOT_SEND);
	}
}

const SEND_PERMS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.EmbedLinks,
];
const EDIT_PERMS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.ReadMessageHistory,
	PermissionFlagsBits.EmbedLinks,
];

/** Refuses channels the invoking member cannot see. */
function assertMemberCanView(
	channel: GuildTextBasedChannel,
	member: unknown,
): void {
	const perms = channel.permissionsFor(member as GuildMember);
	if (!perms?.has(PermissionFlagsBits.ViewChannel)) {
		throw new UserError(NO_CHANNEL_ACCESS);
	}
}

/**
 * Fetches a message created by /embed create (and authored by the bot), after
 * member visibility, bot permission and ownership checks.
 */
async function fetchOwnMessage(
	guild: Guild,
	member: unknown,
	db: Db,
	channelId: string,
	messageId: string,
): Promise<{ channel: GuildTextBasedChannel; message: Message }> {
	const channel = await getTextChannel(guild, channelId);
	assertMemberCanView(channel, member);
	if (!isCustomEmbed(db, messageId)) throw new UserError(NOT_CUSTOM);
	await assertBotCan(guild, channel, EDIT_PERMS);
	let message: Message;
	try {
		message = await channel.messages.fetch(messageId);
	} catch (err) {
		return mapApiError(err);
	}
	if (message.author.id !== guild.client.user.id) {
		throw new UserError('I can only edit messages I sent.');
	}
	return { channel, message };
}

function requireGuild(i: { guild: Guild | null }): Guild {
	if (!i.guild) throw new UserError('This command only works in a server.');
	return i.guild;
}

function readFields(i: ModalSubmitInteraction): EmbedFields {
	return {
		title: i.fields.getTextInputValue('title'),
		description: i.fields.getTextInputValue('description'),
		color: i.fields.getTextInputValue('color'),
		image: i.fields.getTextInputValue('image'),
		footer: i.fields.getTextInputValue('footer'),
	};
}

function requireAccess(i: ModalSubmitInteraction, ctx: BotContext): Guild {
	const guild = requireGuild(i);
	const { level, native } = COMMAND_ACCESS.embed as {
		level: 'admin';
		native: bigint;
	};
	if (
		!hasLevel(
			actorFromInteraction(i),
			getGuildConfig(ctx.db, guild.id),
			level,
			native,
		)
	) {
		throw new UserError(NO_PERMISSION);
	}
	return guild;
}

async function runApi<T>(fn: () => Promise<T>): Promise<T> {
	try {
		return await fn();
	} catch (err) {
		return mapApiError(err);
	}
}

async function handleCreateSubmit(
	i: ModalSubmitInteraction,
	ctx: BotContext,
	channelId: string,
): Promise<void> {
	const guild = requireAccess(i, ctx);
	const built = buildCustomEmbed(readFields(i));
	if (!built.ok) throw new UserError(built.error);
	const channel = await getTextChannel(guild, channelId);
	assertMemberCanView(channel, i.member);
	await assertBotCan(guild, channel, SEND_PERMS);
	const sent = await runApi(() => channel.send({ embeds: [built.embed] }));
	recordCustomEmbed(ctx.db, {
		guildId: guild.id,
		channelId,
		messageId: sent.id,
	});
	await i.reply({
		embeds: [successEmbed(`Embed posted in <#${channelId}>.`)],
		flags: MessageFlags.Ephemeral,
	});
}

async function handleEditSubmit(
	i: ModalSubmitInteraction,
	ctx: BotContext,
	channelId: string,
	messageId: string,
): Promise<void> {
	const guild = requireAccess(i, ctx);
	const built = buildCustomEmbed(readFields(i));
	if (!built.ok) throw new UserError(built.error);
	const { message } = await fetchOwnMessage(
		guild,
		i.member,
		ctx.db,
		channelId,
		messageId,
	);
	// Only embeds are sent: the message's buttons are left untouched.
	await runApi(() =>
		message.edit({ embeds: [built.embed, ...message.embeds.slice(1)] }),
	);
	await i.reply({
		embeds: [successEmbed('Embed updated.')],
		flags: MessageFlags.Ephemeral,
	});
}

async function handleButtonClick(
	i: ButtonInteraction,
	ctx: BotContext,
	rawId: string | undefined,
): Promise<void> {
	const id = Number(rawId);
	const button = Number.isInteger(id) ? getEmbedButton(ctx.db, id) : null;
	if (!button || button.guildId !== i.guildId) {
		throw new UserError('This button is no longer configured.');
	}
	await i.reply({ content: button.response, flags: MessageFlags.Ephemeral });
}

const embedCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('embed')
		.setDescription('Create and manage custom embeds')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s
				.setName('create')
				.setDescription('Post a custom embed in a channel')
				.addChannelOption((o) =>
					o
						.setName('channel')
						.setDescription('Where to post the embed')
						.addChannelTypes(
							ChannelType.GuildText,
							ChannelType.GuildAnnouncement,
						)
						.setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('edit')
				.setDescription('Edit an embed posted by the bot')
				.addStringOption((o) =>
					o
						.setName('message_link')
						.setDescription('Link of the message to edit')
						.setRequired(true),
				),
		)
		.addSubcommandGroup((g) =>
			g
				.setName('button')
				.setDescription('Manage response buttons')
				.addSubcommand((s) =>
					s
						.setName('add')
						.setDescription('Add a response button to a bot message')
						.addStringOption((o) =>
							o
								.setName('message_link')
								.setDescription('Link of the message')
								.setRequired(true),
						)
						.addStringOption((o) =>
							o
								.setName('label')
								.setDescription('Button label')
								.setMaxLength(80)
								.setRequired(true),
						)
						.addStringOption((o) =>
							o
								.setName('response')
								.setDescription('Reply shown when the button is clicked')
								.setMaxLength(2000)
								.setRequired(true),
						),
				),
		),
	access: COMMAND_ACCESS.embed as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		const group = i.options.getSubcommandGroup(false);
		const sub = i.options.getSubcommand();
		if (group === 'button' && sub === 'add') {
			await addButton(i, ctx, guild);
		} else if (sub === 'create') {
			const channel = i.options.getChannel('channel', true, [
				ChannelType.GuildText,
				ChannelType.GuildAnnouncement,
			]);
			const target = await getTextChannel(guild, channel.id);
			assertMemberCanView(target, i.member);
			await assertBotCan(guild, target, SEND_PERMS);
			await i.showModal(
				buildEmbedModal(`embed:create:${channel.id}`, 'Create an embed'),
			);
		} else if (sub === 'edit') {
			const link = checkLinkTarget(
				i.options.getString('message_link', true),
				guild.id,
			);
			const { message } = await fetchOwnMessage(
				guild,
				i.member,
				ctx.db,
				link.channelId,
				link.messageId,
			);
			const first = message.embeds[0];
			await i.showModal(
				buildEmbedModal(
					`embed:edit:${link.channelId}:${link.messageId}`,
					'Edit an embed',
					first ? embedToFields(first) : {},
				),
			);
		}
	},
};

async function addButton(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const link = checkLinkTarget(
		i.options.getString('message_link', true),
		guild.id,
	);
	const { message } = await fetchOwnMessage(
		guild,
		i.member,
		ctx.db,
		link.channelId,
		link.messageId,
	);
	const added = addEmbedButton(ctx.db, {
		guildId: guild.id,
		channelId: link.channelId,
		messageId: link.messageId,
		label: i.options.getString('label', true),
		response: i.options.getString('response', true),
	});
	const buttons = listEmbedButtons(ctx.db, link.messageId);
	const row = buttonRow(buttons);
	try {
		await runApi(() => message.edit({ components: row ? [row] : [] }));
	} catch (err) {
		removeEmbedButton(ctx.db, added.id);
		throw err;
	}
	await i.reply({
		embeds: [
			successEmbed(
				`Button added (${buttons.length}/${MAX_BUTTONS_PER_MESSAGE}).`,
			),
		],
		flags: MessageFlags.Ephemeral,
	});
}

const embedComponents: ComponentHandler = {
	prefix: 'embed',
	async execute(i, ctx) {
		const [, kind, a, b] = i.customId.split(':');
		if (i.isButton() && kind === 'btn') {
			await handleButtonClick(i, ctx, a);
		} else if (i.isModalSubmit() && kind === 'create' && a) {
			await handleCreateSubmit(i, ctx, a);
		} else if (i.isModalSubmit() && kind === 'edit' && a && b) {
			await handleEditSubmit(i, ctx, a, b);
		}
	},
};

export const embedsModule: Module = {
	name: 'embeds',
	commands: [embedCommand],
	components: [embedComponents],
};
