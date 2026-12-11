import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	type ChatInputCommandInteraction,
	EmbedBuilder,
	InteractionContextType,
	type InteractionReplyOptions,
	MessageFlags,
	SlashCommandBuilder,
} from 'discord.js';
import { fetchImage } from '../../core/canvas/fetch-image.js';
import { renderRankCard } from '../../core/canvas/rank-card.js';
import { COLORS } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import { levelFromXp } from '../../core/level-math.js';
import type {
	BotContext,
	ComponentHandler,
	SlashCommand,
} from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { getXp, rankedCount, rankOf, topPage } from '../../db/levels.js';

const PAGE_SIZE = 10;

function requireGuildId(i: { guildId: string | null }): string {
	if (!i.guildId) throw new UserError('This command only works in a server.');
	return i.guildId;
}

export const rankCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('rank')
		.setDescription('Show the rank card of a member')
		.setContexts(InteractionContextType.Guild)
		.addUserOption((o) =>
			o.setName('member').setDescription('The member (default: you)'),
		),
	access: COMMAND_ACCESS.rank as { level: 'everyone' },
	async execute(i, ctx) {
		const guildId = requireGuildId(i);
		const user = i.options.getUser('member') ?? i.user;
		if (user.bot) throw new UserError("Bots don't earn XP.");
		await i.deferReply();
		const member =
			i.guild?.members.cache.get(user.id) ??
			(await i.guild?.members.fetch(user.id).catch(() => null)) ??
			null;
		const xp = getXp(ctx.db, guildId, user.id);
		const progress = levelFromXp(xp);
		const avatar = await fetchImage(
			user.displayAvatarURL({ extension: 'png', size: 256 }),
		);
		const png = await renderRankCard({
			username: member?.displayName ?? user.displayName,
			avatar,
			level: progress.level,
			rank: rankOf(ctx.db, guildId, user.id),
			xpIntoLevel: progress.xpIntoLevel,
			xpForNext: progress.xpForNext,
		});
		await i.editReply({ files: [{ attachment: png, name: 'rank.png' }] });
	},
};

function totalPages(count: number): number {
	return Math.max(1, Math.ceil(count / PAGE_SIZE));
}

/** Builds one leaderboard page; the page is clamped to [1, total]. */
function leaderboardPage(
	ctx: BotContext,
	guildId: string,
	userId: string,
	requested: number,
): Pick<InteractionReplyOptions, 'embeds' | 'components' | 'allowedMentions'> {
	const count = rankedCount(ctx.db, guildId);
	if (count === 0) throw new UserError('No one has earned XP yet.');
	const total = totalPages(count);
	const page = Math.min(Math.max(1, requested), total);
	const rows = topPage(ctx.db, guildId, page - 1, PAGE_SIZE);
	const lines = rows.map(
		(r) =>
			`**${r.rank}.** <@${r.userId}> — Level ${levelFromXp(r.xp).level} (${r.xp.toLocaleString('en-US')} XP)`,
	);
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle('Leaderboard')
		.setDescription(lines.join('\n'))
		.setFooter({ text: `Page ${page}/${total}` });
	const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId(`top:${userId}:${page - 1}`)
			.setLabel('Previous')
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(page <= 1),
		new ButtonBuilder()
			.setCustomId(`top:${userId}:${page + 1}`)
			.setLabel('Next')
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(page >= total),
	);
	return {
		embeds: [embed],
		components: [row],
		allowedMentions: { parse: [] },
	};
}

export const topCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('top')
		.setDescription('Show the XP leaderboard')
		.setContexts(InteractionContextType.Guild)
		.addIntegerOption((o) =>
			o
				.setName('page')
				.setDescription('Page number')
				.setMinValue(1)
				.setMaxValue(100000),
		),
	access: COMMAND_ACCESS.top as { level: 'everyone' },
	async execute(i: ChatInputCommandInteraction, ctx) {
		const guildId = requireGuildId(i);
		const page = i.options.getInteger('page') ?? 1;
		await i.reply(leaderboardPage(ctx, guildId, i.user.id, page));
	},
};

export const topComponents: ComponentHandler = {
	prefix: 'top',
	async execute(i, ctx) {
		if (!i.isButton()) return;
		const [, ownerId, rawPage] = i.customId.split(':');
		const page = Number(rawPage);
		if (!ownerId || !Number.isInteger(page) || page < 1 || !i.guildId) {
			throw new UserError('This button is no longer valid.');
		}
		if (i.user.id !== ownerId) {
			await i.reply({
				content: 'Use /top to browse the leaderboard yourself.',
				flags: MessageFlags.Ephemeral,
			});
			return;
		}
		await i.update(leaderboardPage(ctx, i.guildId, ownerId, page));
	},
};
