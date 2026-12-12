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
	ModalBuilder,
	type ModalSubmitInteraction,
	StringSelectMenuBuilder,
	type StringSelectMenuInteraction,
	TextInputBuilder,
	TextInputStyle,
} from 'discord.js';
import { apiCode, mapApiError } from '../../core/api-errors.js';
import { COLORS, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext } from '../../core/module.js';
import { getGuildConfig } from '../../db/guild-config.js';
import {
	channelCreateErrorMessage,
	closeCooldown,
	closeCooldownKey,
	closeCooldownMessage,
	panelView,
	renderTicketMessage,
	ticketChannelName,
	ticketOverwrites,
} from './rules.js';
import {
	attachChannel,
	closeByChannel,
	deleteTicket,
	getCategory,
	listCategories,
	listPanels,
	removePanelByMessage,
	reserveTicket,
	type TicketCategory,
} from './store.js';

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

export const TICKET_REASON_MAX = 500;

export function reasonModal(categoryId: number): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(`ticket:reason:${categoryId}`)
		.setTitle('Open a ticket')
		.addComponents(
			new ActionRowBuilder<TextInputBuilder>().addComponents(
				new TextInputBuilder()
					.setCustomId('reason')
					.setLabel('Reason')
					.setStyle(TextInputStyle.Paragraph)
					.setRequired(true)
					.setMaxLength(TICKET_REASON_MAX),
			),
		);
}

async function runOpenTicket(
	i: ModalSubmitInteraction,
	ctx: BotContext,
	categoryId: number,
	reason: string,
): Promise<void> {
	const guild = i.guild;
	const category = guild ? getCategory(ctx.db, guild.id, categoryId) : null;
	if (!guild || !category) {
		throw new UserError('This ticket category no longer exists.');
	}
	const ownerId = i.user.id;
	const wait = closeCooldown.check(closeCooldownKey(guild.id, ownerId));
	if (!wait.ok) throw new UserError(closeCooldownMessage(wait.retryAfterMs));
	const me = guild.members.me ?? (await guild.members.fetchMe());
	// Roles deleted since setup would make the whole request fail.
	const usable = (id: string) => id !== guild.id && guild.roles.cache.has(id);
	const staffRoleIds = category.staffRoleIds.filter(usable);
	const config = getGuildConfig(ctx.db, guild.id);
	const accessRoleIds = [
		...new Set([
			...staffRoleIds,
			...[...config.modRoleIds, ...config.adminRoleIds].filter(usable),
		]),
	];
	// A deleted Discord category would make channel creation fail.
	const parent =
		category.parentId && guild.channels.cache.has(category.parentId)
			? category.parentId
			: undefined;
	const input = {
		guildId: guild.id,
		ownerId,
		categoryId: category.id,
		ownerTag: i.user.tag,
		reason,
	};
	let reserved = reserveTicket(ctx.db, input);
	if (
		!reserved.ok &&
		reserved.existing.channelId &&
		!guild.channels.cache.has(reserved.existing.channelId)
	) {
		// Its channel was deleted while the bot was offline: free the owner.
		closeByChannel(ctx.db, reserved.existing.channelId);
		reserved = reserveTicket(ctx.db, input);
	}
	if (!reserved.ok) {
		const { channelId } = reserved.existing;
		throw new UserError(
			channelId
				? `You already have an open ticket: <#${channelId}>. Close it before opening another one.`
				: 'Your ticket is already being opened. Please wait a moment.',
		);
	}
	const ticket = reserved.ticket;
	let channel: Awaited<ReturnType<Guild['channels']['create']>>;
	try {
		channel = await guild.channels.create({
			name: ticketChannelName(ticket.number),
			type: ChannelType.GuildText,
			parent,
			permissionOverwrites: ticketOverwrites({
				guildId: guild.id,
				ownerId,
				botId: me.id,
				roleIds: accessRoleIds,
			}),
		});
	} catch (err) {
		deleteTicket(ctx.db, ticket.id);
		const message = channelCreateErrorMessage(apiCode(err));
		if (message) throw new UserError(message);
		return mapApiError(err);
	}
	let attached = false;
	try {
		attached = attachChannel(ctx.db, ticket.id, channel.id);
	} catch (err) {
		ctx.logger.warn({ err, ticketId: ticket.id }, 'could not attach channel');
	}
	if (!attached) {
		// Purged reservation or failed write: undo everything.
		deleteTicket(ctx.db, ticket.id);
		await channel.delete().catch(() => undefined);
		throw new UserError(
			'Something went wrong while opening your ticket. Please try again.',
		);
	}
	try {
		const embed: APIEmbed = new EmbedBuilder()
			.setColor(COLORS.info)
			.setDescription(renderTicketMessage(category.welcomeMessage, ownerId))
			.addFields({ name: 'Reason', value: reason })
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

export async function openTicket(
	i: ModalSubmitInteraction,
	ctx: BotContext,
	categoryId: number,
): Promise<void> {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const reason = i.fields.getTextInputValue('reason').trim();
	if (!reason) throw new UserError('Please give a reason for your ticket.');
	await runOpenTicket(i, ctx, categoryId, reason);
}

/** Asks for the reason; the ticket opens when the form is sent. */
export async function askReason(
	i: ButtonInteraction | StringSelectMenuInteraction,
	ctx: BotContext,
	categoryId: number,
): Promise<void> {
	await i.showModal(reasonModal(categoryId));
	if (i.isStringSelectMenu() && i.guild) {
		// Reset the selection so the same category can be picked again.
		try {
			await i.message.edit({
				...panelMessage(
					i.message.embeds[0]?.title ?? 'Support',
					listCategories(ctx.db, i.guild.id),
				),
				allowedMentions: { parse: [] },
			});
		} catch (err) {
			ctx.logger.warn(
				{ err, guildId: i.guild.id },
				'could not reset ticket menu',
			);
		}
	}
}
