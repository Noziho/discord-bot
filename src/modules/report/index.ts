import {
	ActionRowBuilder,
	ApplicationCommandType,
	type ChatInputCommandInteraction,
	ContextMenuCommandBuilder,
	EmbedBuilder,
	type Guild,
	type GuildBasedChannel,
	InteractionContextType,
	MessageFlags,
	ModalBuilder,
	type ModalSubmitInteraction,
	SlashCommandBuilder,
	TextInputBuilder,
	TextInputStyle,
	type User,
} from 'discord.js';
import { createCooldown } from '../../core/cooldown.js';
import { COLORS, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type {
	BotContext,
	ComponentHandler,
	ContextMenuCommand,
	Module,
	SlashCommand,
} from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { truncate } from '../../core/text.js';
import { getGuildConfig } from '../../db/guild-config.js';

export const reportCooldown = createCooldown(60_000);

const REASON_MAX = 1000;

export function buildReportEmbed(r: {
	reporterId: string;
	targetId: string;
	reason: string;
	messageUrl?: string;
	messageContent?: string | null;
}): EmbedBuilder {
	const embed = new EmbedBuilder()
		.setColor(COLORS.warning)
		.setTitle('New report')
		.addFields(
			{ name: 'Reporter', value: `<@${r.reporterId}>`, inline: true },
			{
				name: 'Reported member',
				value: r.targetId ? `<@${r.targetId}>` : 'Unknown (message deleted)',
				inline: true,
			},
			{ name: 'Reason', value: truncate(r.reason, 1024) },
		)
		.setTimestamp();
	if (r.messageUrl) {
		embed.addFields({
			name: 'Message',
			value: truncate(r.messageUrl, 1024),
		});
	}
	if (r.messageContent) {
		embed.addFields({
			name: 'Message content',
			value: truncate(r.messageContent, 1024),
		});
	}
	return embed;
}

function checkTarget(reporter: User, target: User): void {
	if (target.id === reporter.id || target.bot) {
		throw new UserError("You can't report this member.");
	}
}

async function getReportChannel(guild: Guild, ctx: BotContext) {
	const { reportChannelId } = getGuildConfig(ctx.db, guild.id);
	if (!reportChannelId)
		throw new UserError('Reports are not enabled on this server.');
	const channel: GuildBasedChannel | null = await guild.channels
		.fetch(reportChannelId)
		.catch(() => null);
	if (!channel?.isTextBased()) {
		throw new UserError('Reports are not enabled on this server.');
	}
	return channel;
}

async function submitReport(
	i: ChatInputCommandInteraction | ModalSubmitInteraction,
	ctx: BotContext,
	target: User | null,
	report: {
		reason: string;
		messageUrl?: string;
		messageContent?: string | null;
	},
): Promise<void> {
	const guild = i.guild;
	if (!guild) throw new UserError('This command only works in a server.');
	if (target) checkTarget(i.user, target);
	const channel = await getReportChannel(guild, ctx);
	const cooldownKey = `${guild.id}:${i.user.id}`;
	const cd = reportCooldown.check(cooldownKey);
	if (!cd.ok) {
		throw new UserError(
			`Please wait ${Math.ceil(cd.retryAfterMs / 1000)} s before sending another report.`,
		);
	}
	await channel.send({
		embeds: [
			buildReportEmbed({
				reporterId: i.user.id,
				targetId: target?.id ?? '',
				...report,
			}),
		],
	});
	// Consumed only after a successful send, so a failure doesn't lock the reporter out.
	reportCooldown.tryConsume(cooldownKey);
	await i.reply({
		embeds: [successEmbed('Report sent, thank you.')],
		flags: MessageFlags.Ephemeral,
	});
}

const reportCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('report')
		.setDescription('Report a member to the moderators')
		.setContexts(InteractionContextType.Guild)
		.addUserOption((o) =>
			o
				.setName('member')
				.setDescription('The member to report')
				.setRequired(true),
		)
		.addStringOption((o) =>
			o
				.setName('reason')
				.setDescription('Why you are reporting this member')
				.setMaxLength(REASON_MAX)
				.setRequired(true),
		),
	access: COMMAND_ACCESS.report,
	async execute(i, ctx) {
		await submitReport(i, ctx, i.options.getUser('member', true), {
			reason: i.options.getString('reason', true),
		});
	},
};

const reportMessageMenu: ContextMenuCommand = {
	data: new ContextMenuCommandBuilder()
		.setName('Report message')
		.setType(ApplicationCommandType.Message)
		.setContexts(InteractionContextType.Guild),
	access: COMMAND_ACCESS.report,
	async execute(i) {
		if (!i.isMessageContextMenuCommand()) return;
		checkTarget(i.user, i.targetMessage.author);
		const modal = new ModalBuilder()
			.setCustomId(
				`report:message:${i.targetMessage.channelId}:${i.targetMessage.id}`,
			)
			.setTitle('Report message')
			.addComponents(
				new ActionRowBuilder<TextInputBuilder>().addComponents(
					new TextInputBuilder()
						.setCustomId('reason')
						.setLabel('Reason')
						.setStyle(TextInputStyle.Paragraph)
						.setMaxLength(REASON_MAX)
						.setRequired(true),
				),
			);
		await i.showModal(modal);
	},
};

const reportModal: ComponentHandler = {
	prefix: 'report',
	async execute(i, ctx) {
		if (!i.isModalSubmit()) return;
		const [, kind, channelId, messageId] = i.customId.split(':');
		if (kind !== 'message' || !channelId || !messageId || !i.guild) return;
		await handleMessageReport(i, ctx, channelId, messageId);
	},
};

async function handleMessageReport(
	i: ModalSubmitInteraction,
	ctx: BotContext,
	channelId: string,
	messageId: string,
): Promise<void> {
	const guild = i.guild as Guild;
	const channel = await guild.channels.fetch(channelId).catch(() => null);
	const message = channel?.isTextBased()
		? await channel.messages.fetch(messageId).catch(() => null)
		: null;
	const url = `https://discord.com/channels/${guild.id}/${channelId}/${messageId}`;
	// Message deleted meanwhile: still send the report, author unknown.
	await submitReport(i, ctx, message?.author ?? null, {
		reason: i.fields.getTextInputValue('reason'),
		messageUrl: url,
		messageContent: message?.content || null,
	});
}

export const reportModule: Module = {
	name: 'report',
	commands: [reportCommand],
	contextMenus: [reportMessageMenu],
	components: [reportModal],
};
