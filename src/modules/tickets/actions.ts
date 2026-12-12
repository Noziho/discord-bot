import {
	ActionRowBuilder,
	AttachmentBuilder,
	ButtonBuilder,
	type ButtonInteraction,
	ButtonStyle,
	ChannelType,
	type ChatInputCommandInteraction,
	EmbedBuilder,
	type Guild,
	type GuildTextBasedChannel,
	MessageFlags,
	OverwriteType,
	PermissionsBitField,
} from 'discord.js';
import { apiCode, mapApiError } from '../../core/api-errors.js';
import { COLORS, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext } from '../../core/module.js';
import { actorFromInteraction } from '../../core/registry.js';
import { getGuildConfig } from '../../db/guild-config.js';
import {
	closeCooldown,
	closeCooldownKey,
	createRenameLimiter,
	formatMinutes,
	isTicketStaff,
	padTicketNumber,
	TICKET_PERMS,
} from './rules.js';
import {
	closeByChannel,
	getCategory,
	getTicketByChannel,
	getTicketConfig,
	markClosing,
	setClaimed,
	type Ticket,
	type TicketCategory,
} from './store.js';
import { collectMessages, renderTranscript } from './transcript.js';

export const CLOSE_DELAY_MS = 10_000;
const MAX_TRANSCRIPT_BYTES = 8 * 1024 * 1024;
const NOT_OPEN = 'This is not an open ticket.';

const renameLimiter = createRenameLimiter();

type TicketInteraction = ButtonInteraction | ChatInputCommandInteraction;

/** Loads the open ticket of the interaction's channel (never trusts button ids). */
export function requireTicket(
	i: TicketInteraction,
	ctx: BotContext,
	expectedId?: number,
): { ticket: Ticket; category: TicketCategory | null } {
	if (!i.guildId) throw new UserError(NOT_OPEN);
	const ticket = getTicketByChannel(ctx.db, i.channelId);
	if (
		!ticket ||
		ticket.guildId !== i.guildId ||
		ticket.status !== 'open' ||
		(expectedId !== undefined && ticket.id !== expectedId)
	) {
		throw new UserError(NOT_OPEN);
	}
	return {
		ticket,
		category: getCategory(ctx.db, ticket.guildId, ticket.categoryId),
	};
}

function isStaff(
	i: TicketInteraction,
	ctx: BotContext,
	category: TicketCategory | null,
): boolean {
	const actor = actorFromInteraction(i);
	return isTicketStaff(
		actor.roleIds,
		category,
		actor,
		getGuildConfig(ctx.db, i.guildId as string),
	);
}

function requireStaff(
	i: TicketInteraction,
	ctx: BotContext,
	category: TicketCategory | null,
	message: string,
): void {
	if (!isStaff(i, ctx, category)) throw new UserError(message);
}

export async function claim(
	i: ButtonInteraction,
	ctx: BotContext,
	id: number,
): Promise<void> {
	const { ticket, category } = requireTicket(i, ctx, id);
	requireStaff(i, ctx, category, 'Only staff can claim tickets.');
	if (ticket.claimedBy) {
		throw new UserError(`Already claimed by <@${ticket.claimedBy}>.`);
	}
	if (!setClaimed(ctx.db, ticket.id, i.user.id)) {
		const fresh = getTicketByChannel(ctx.db, i.channelId);
		throw new UserError(
			fresh?.claimedBy ? `Already claimed by <@${fresh.claimedBy}>.` : NOT_OPEN,
		);
	}
	await i.reply({
		content: `<@${i.user.id}> claimed this ticket.`,
		allowedMentions: { parse: [] },
	});
}

function requireOwnerOrStaff(
	i: TicketInteraction,
	ctx: BotContext,
	ticket: Ticket,
	category: TicketCategory | null,
): void {
	if (i.user.id === ticket.ownerId) return;
	requireStaff(
		i,
		ctx,
		category,
		'Only the ticket owner or staff can close it.',
	);
}

export async function askClose(
	i: TicketInteraction,
	ctx: BotContext,
	id?: number,
): Promise<void> {
	const { ticket, category } = requireTicket(i, ctx, id);
	requireOwnerOrStaff(i, ctx, ticket, category);
	await i.reply({
		content: 'Close this ticket? A transcript will be saved.',
		components: [
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setCustomId(`ticket:close-confirm:${ticket.id}`)
					.setLabel('Close ticket')
					.setStyle(ButtonStyle.Danger),
			),
		],
		flags: MessageFlags.Ephemeral,
	});
}

async function tagOf(ctx: BotContext, userId: string): Promise<string> {
	try {
		return (await ctx.client.users.fetch(userId)).tag;
	} catch {
		return userId;
	}
}

async function sendTranscript(
	i: ButtonInteraction,
	ctx: BotContext,
	guild: Guild,
	channel: GuildTextBasedChannel,
	ticket: Ticket,
	category: TicketCategory | null,
	closedAt: Date,
): Promise<void> {
	const padded = padTicketNumber(ticket.number);
	let messageCount = 0;
	let file: AttachmentBuilder | null = null;
	let tooLarge = false;
	let failed = false;
	try {
		const { messages, truncated } = await collectMessages(channel);
		messageCount = messages.length;
		const html = renderTranscript(
			{
				guildName: guild.name,
				channelName: channel.name,
				number: ticket.number,
				categoryName: category?.name ?? 'Deleted category',
				ownerTag: await tagOf(ctx, ticket.ownerId),
				openedAt: ticket.createdAt,
				closedAt,
				closedByTag: i.user.tag,
				claimedByTag: ticket.claimedBy
					? await tagOf(ctx, ticket.claimedBy)
					: null,
				truncated,
			},
			messages,
		);
		const buffer = Buffer.from(html, 'utf8');
		if (buffer.byteLength > MAX_TRANSCRIPT_BYTES) tooLarge = true;
		else
			file = new AttachmentBuilder(buffer, { name: `ticket-${padded}.html` });
	} catch (err) {
		failed = true;
		ctx.logger.warn({ err, ticketId: ticket.id }, 'could not build transcript');
	}
	const files = file ? [file] : [];

	const { transcriptChannelId } = getTicketConfig(ctx.db, guild.id);
	if (transcriptChannelId) {
		try {
			const target = await guild.channels.fetch(transcriptChannelId);
			if (!target?.isTextBased()) throw new Error('not a text channel');
			const embed = new EmbedBuilder()
				.setColor(COLORS.info)
				.setTitle(`Ticket #${padded} closed`)
				.addFields(
					{ name: 'Owner', value: `<@${ticket.ownerId}>`, inline: true },
					{
						name: 'Category',
						value: category?.name ?? 'Deleted category',
						inline: true,
					},
					{
						name: 'Claimed by',
						value: ticket.claimedBy ? `<@${ticket.claimedBy}>` : 'Unclaimed',
						inline: true,
					},
					{ name: 'Closed by', value: `<@${i.user.id}>`, inline: true },
					{
						name: 'Messages',
						value: failed ? 'unavailable' : String(messageCount),
						inline: true,
					},
				);
			if (tooLarge)
				embed.setFooter({ text: 'The transcript was too large to attach.' });
			await target.send({
				embeds: [embed],
				files,
				allowedMentions: { parse: [] },
			});
		} catch (err) {
			ctx.logger.warn(
				{ err, ticketId: ticket.id },
				'could not send transcript to the transcripts channel',
			);
		}
	}

	try {
		const owner = await ctx.client.users.fetch(ticket.ownerId);
		const note = `Here is the transcript of your ticket #${padded} in ${guild.name}.`;
		await owner.send({
			content: tooLarge
				? `${note}\nThe transcript was too large to attach.`
				: note,
			files,
			allowedMentions: { parse: [] },
		});
	} catch (err) {
		ctx.logger.warn(
			{ err, ticketId: ticket.id },
			'could not DM the transcript',
		);
	}
}

function safeTicketId(ctx: BotContext, channelId: string): number | undefined {
	try {
		return getTicketByChannel(ctx.db, channelId)?.id;
	} catch {
		return undefined;
	}
}

export async function deleteTicketChannel(
	ctx: BotContext,
	channelId: string,
): Promise<void> {
	try {
		const channel = await ctx.client.channels.fetch(channelId);
		if (channel) await channel.delete();
	} catch (err) {
		if (apiCode(err) !== 10003) {
			ctx.logger.warn(
				{ err, channelId, ticketId: safeTicketId(ctx, channelId) },
				'could not delete ticket channel',
			);
			return;
		}
	}
	try {
		closeByChannel(ctx.db, channelId);
	} catch (err) {
		ctx.logger.warn({ err, channelId }, 'could not mark ticket closed');
	}
}

export function scheduleChannelDelete(
	ctx: BotContext,
	channelId: string,
	delayMs: number,
): void {
	setTimeout(
		() => {
			void deleteTicketChannel(ctx, channelId);
		},
		Math.max(0, delayMs),
	).unref();
}

export async function closeTicket(
	i: ButtonInteraction,
	ctx: BotContext,
	id: number,
): Promise<void> {
	const { ticket, category } = requireTicketForClose(i, ctx, id);
	requireOwnerOrStaff(i, ctx, ticket, category);
	const guild = i.guild;
	const channel = i.channel;
	if (!guild || !channel?.isTextBased() || channel.isDMBased()) {
		throw new UserError(NOT_OPEN);
	}
	const closedAt = new Date();
	if (!markClosing(ctx.db, ticket.id, closedAt)) {
		throw new UserError('This ticket is already closing.');
	}
	const channelId = ticket.channelId as string;
	closeCooldown.tryConsume(closeCooldownKey(guild.id, ticket.ownerId));
	try {
		try {
			await i.deferUpdate();
		} catch (err) {
			ctx.logger.warn({ err, ticketId: ticket.id }, 'could not defer update');
		}
		try {
			await i.editReply({ components: [] });
		} catch (err) {
			ctx.logger.warn(
				{ err, ticketId: ticket.id },
				'could not clear the confirm button',
			);
		}
		try {
			await channel.send({
				content: `Ticket closed by <@${i.user.id}>. This channel will be deleted in 10 seconds.`,
				allowedMentions: { parse: [] },
			});
		} catch (err) {
			ctx.logger.warn(
				{ err, ticketId: ticket.id },
				'could not post the closing message',
			);
		}
		try {
			await sendTranscript(i, ctx, guild, channel, ticket, category, closedAt);
		} catch (err) {
			ctx.logger.warn({ err, ticketId: ticket.id }, 'transcript step failed');
		}
	} finally {
		scheduleChannelDelete(ctx, channelId, CLOSE_DELAY_MS);
	}
}

// Like requireTicket, but a ticket that is already closing gets its own message.
function requireTicketForClose(
	i: ButtonInteraction,
	ctx: BotContext,
	id: number,
): { ticket: Ticket; category: TicketCategory | null } {
	const ticket = getTicketByChannel(ctx.db, i.channelId);
	if (
		ticket &&
		ticket.guildId === i.guildId &&
		ticket.id === id &&
		ticket.status === 'closing'
	) {
		throw new UserError('This ticket is already closing.');
	}
	return requireTicket(i, ctx, id);
}

function ticketChannel(
	i: ChatInputCommandInteraction,
): GuildTextBasedChannel & { type: ChannelType.GuildText } {
	const channel = i.channel;
	if (channel?.type !== ChannelType.GuildText) throw new UserError(NOT_OPEN);
	return channel as GuildTextBasedChannel & { type: ChannelType.GuildText };
}

export async function addMember(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
): Promise<void> {
	const { category } = requireTicket(i, ctx);
	requireStaff(i, ctx, category, 'Only staff can add people to a ticket.');
	const channel = ticketChannel(i);
	const user = i.options.getUser('member', true);
	const perms = Object.fromEntries(
		new PermissionsBitField(TICKET_PERMS).toArray().map((name) => [name, true]),
	);
	try {
		await channel.permissionOverwrites.edit(user, perms, {
			type: OverwriteType.Member,
		});
	} catch (err) {
		return mapApiError(err);
	}
	await i.reply({
		content: `<@${user.id}> was added to the ticket.`,
		allowedMentions: { users: [user.id] },
	});
}

export async function removeMember(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
): Promise<void> {
	const { ticket, category } = requireTicket(i, ctx);
	requireStaff(i, ctx, category, 'Only staff can remove people from a ticket.');
	const channel = ticketChannel(i);
	const user = i.options.getUser('member', true);
	if (user.id === ticket.ownerId) {
		throw new UserError("You can't remove the ticket owner.");
	}
	if (user.id === i.client.user.id) {
		throw new UserError("You can't remove me from the ticket.");
	}
	if (!channel.permissionOverwrites.cache.has(user.id)) {
		throw new UserError(
			`<@${user.id}> has no personal access to this ticket (they may see it through a role).`,
		);
	}
	try {
		await channel.permissionOverwrites.delete(user);
	} catch (err) {
		return mapApiError(err);
	}
	await i.reply({
		embeds: [successEmbed(`<@${user.id}> was removed from the ticket.`)],
		flags: MessageFlags.Ephemeral,
		allowedMentions: { parse: [] },
	});
}

export async function renameTicket(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
): Promise<void> {
	const { category } = requireTicket(i, ctx);
	requireStaff(i, ctx, category, 'Only staff can rename tickets.');
	const channel = ticketChannel(i);
	const name = i.options.getString('name', true);
	const res = renameLimiter.tryConsume(channel.id);
	if (!res.ok) {
		throw new UserError(
			`Discord only allows 2 renames every 10 minutes. Try again in ${formatMinutes(res.retryAfterMs)}.`,
		);
	}
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	try {
		await channel.setName(name);
	} catch (err) {
		renameLimiter.refund(channel.id);
		return mapApiError(err);
	}
	await i.editReply({
		embeds: [successEmbed('Ticket renamed.')],
		allowedMentions: { parse: [] },
	});
}
