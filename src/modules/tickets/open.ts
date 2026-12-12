import {
	ActionRowBuilder,
	type APIEmbed,
	ButtonBuilder,
	type ButtonInteraction,
	ButtonStyle,
	ChannelType,
	EmbedBuilder,
	type Guild,
	MessageFlags,
	type OverwriteResolvable,
	PermissionFlagsBits,
	StringSelectMenuBuilder,
	type StringSelectMenuInteraction,
} from 'discord.js';
import { apiCode, mapApiError } from '../../core/api-errors.js';
import { COLORS, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext } from '../../core/module.js';
import { panelView, renderTicketMessage, ticketChannelName } from './rules.js';
import {
	attachChannel,
	deleteTicket,
	getCategory,
	listCategories,
	listPanels,
	removePanelByMessage,
	reserveTicket,
	type TicketCategory,
} from './store.js';

const TICKET_PERMS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.ReadMessageHistory,
	PermissionFlagsBits.AttachFiles,
	PermissionFlagsBits.EmbedLinks,
];

export function panelMessage(
	title: string,
	categories: TicketCategory[],
): {
	embeds: EmbedBuilder[];
	components: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[];
} {
	const view = panelView(categories);
	const embed = new EmbedBuilder().setColor(COLORS.info).setTitle(title);
	if (view.kind === 'button') {
		return {
			embeds: [embed.setDescription('Click below to open a ticket.')],
			components: [
				new ActionRowBuilder<ButtonBuilder>().addComponents(
					new ButtonBuilder()
						.setCustomId(`ticket:open:${view.categoryId}`)
						.setLabel('Open a ticket')
						.setStyle(ButtonStyle.Success),
				),
			],
		};
	}
	if (view.kind === 'menu') {
		return {
			embeds: [embed.setDescription('Pick a category below to open a ticket.')],
			components: [
				new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
					new StringSelectMenuBuilder()
						.setCustomId('ticket:menu')
						.setPlaceholder('Choose a category')
						.addOptions(view.options),
				),
			],
		};
	}
	return {
		embeds: [embed.setDescription('No ticket category is available yet.')],
		components: [],
	};
}

/** Rewrites every panel of the guild from the current categories. */
export async function refreshPanels(
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const categories = listCategories(ctx.db, guild.id);
	for (const panel of listPanels(ctx.db, guild.id)) {
		try {
			const channel = await guild.channels.fetch(panel.channelId);
			if (!channel?.isTextBased()) {
				removePanelByMessage(ctx.db, panel.messageId);
				continue;
			}
			const message = await channel.messages.fetch(panel.messageId);
			await message.edit({
				...panelMessage(panel.title, categories),
				allowedMentions: { parse: [] },
			});
		} catch (err) {
			const code = apiCode(err);
			if (code === 10003 || code === 10008) {
				removePanelByMessage(ctx.db, panel.messageId);
			} else {
				ctx.logger.warn(
					{ err, guildId: guild.id, messageId: panel.messageId },
					'could not refresh ticket panel',
				);
			}
		}
	}
}

export async function openTicket(
	i: ButtonInteraction | StringSelectMenuInteraction,
	ctx: BotContext,
	categoryId: number,
): Promise<void> {
	const guild = i.guild;
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const category = guild ? getCategory(ctx.db, guild.id, categoryId) : null;
	if (!guild || !category) {
		throw new UserError('This ticket category no longer exists.');
	}
	const ownerId = i.user.id;
	const reserved = reserveTicket(ctx.db, {
		guildId: guild.id,
		ownerId,
		categoryId: category.id,
	});
	if (!reserved.ok) {
		const { channelId } = reserved.existing;
		throw new UserError(
			channelId
				? `You already have an open ticket: <#${channelId}>. Close it before opening another one.`
				: 'Your ticket is already being opened. Please wait a moment.',
		);
	}
	const ticket = reserved.ticket;
	const me = guild.members.me ?? (await guild.members.fetchMe());
	// Roles deleted since setup would make the whole request fail.
	const staffRoleIds = category.staffRoleIds.filter(
		(id) => id !== guild.id && guild.roles.cache.has(id),
	);
	const permissionOverwrites: OverwriteResolvable[] = [
		{ id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
		{ id: ownerId, allow: TICKET_PERMS },
		...staffRoleIds.map((id) => ({ id, allow: TICKET_PERMS })),
		{
			id: me.id,
			allow: [...TICKET_PERMS, PermissionFlagsBits.ManageChannels],
		},
	];
	let channel: Awaited<ReturnType<Guild['channels']['create']>>;
	try {
		channel = await guild.channels.create({
			name: ticketChannelName(ticket.number),
			type: ChannelType.GuildText,
			parent: category.parentId ?? undefined,
			permissionOverwrites,
		});
	} catch (err) {
		deleteTicket(ctx.db, ticket.id);
		return mapApiError(err);
	}
	if (!attachChannel(ctx.db, ticket.id, channel.id)) {
		// The reservation expired and was purged while the channel was created.
		await channel.delete().catch(() => undefined);
		throw new UserError(
			'Something went wrong while opening your ticket. Please try again.',
		);
	}
	try {
		const embed: APIEmbed = new EmbedBuilder()
			.setColor(COLORS.info)
			.setDescription(renderTicketMessage(category.welcomeMessage, ownerId))
			.toJSON();
		await channel.send({
			content: [`<@${ownerId}>`, ...staffRoleIds.map((id) => `<@&${id}>`)].join(
				' ',
			),
			embeds: [embed],
			components: [
				new ActionRowBuilder<ButtonBuilder>().addComponents(
					new ButtonBuilder()
						.setCustomId(`ticket:claim:${ticket.id}`)
						.setLabel('Claim')
						.setStyle(ButtonStyle.Secondary),
					new ButtonBuilder()
						.setCustomId(`ticket:close:${ticket.id}`)
						.setLabel('Close')
						.setStyle(ButtonStyle.Danger),
				),
			],
			allowedMentions: { users: [ownerId], roles: staffRoleIds },
		});
	} catch (err) {
		deleteTicket(ctx.db, ticket.id);
		await channel.delete().catch(() => undefined);
		return mapApiError(err);
	}
	await i.editReply({
		embeds: [successEmbed(`Your ticket is open: <#${channel.id}>.`)],
		allowedMentions: { parse: [] },
	});
}
