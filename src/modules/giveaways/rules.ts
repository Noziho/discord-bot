import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
} from 'discord.js';
import { parseDuration } from '../../core/duration.js';
import { COLORS } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { Giveaway } from './store.js';

export const MIN_DURATION_S = 60;
export const MAX_DURATION_S = 5_184_000; // 60 days
export const MAX_WINNERS = 20;
export const PRIZE_MAX = 200;
export const MAX_LEVEL = 1000;

export function parseGiveawayDuration(input: string): number {
	const seconds = parseDuration(input);
	if (seconds === null) {
		throw new UserError('Use a duration like 30m, 2h or 1d12h.');
	}
	if (seconds < MIN_DURATION_S || seconds > MAX_DURATION_S) {
		throw new UserError('A giveaway lasts between 1 minute and 60 days.');
	}
	return seconds;
}

export function entryProblem(
	member: { roleIds: string[]; level: number },
	g: Pick<Giveaway, 'requiredRoleId' | 'requiredLevel'>,
): string | null {
	if (g.requiredRoleId && !member.roleIds.includes(g.requiredRoleId)) {
		return `You need the <@&${g.requiredRoleId}> role to enter.`;
	}
	if (g.requiredLevel !== null && member.level < g.requiredLevel) {
		return `You need to be level ${g.requiredLevel} to enter.`;
	}
	return null;
}

/** Draws without replacement (partial Fisher-Yates) from deduplicated candidates. */
export function pickWinners(
	candidates: string[],
	count: number,
	random: () => number = Math.random,
): string[] {
	const pool = [...new Set(candidates)];
	const n = Math.min(Math.max(0, count), pool.length);
	for (let i = 0; i < n; i++) {
		const j = i + Math.floor(random() * (pool.length - i));
		const tmp = pool[i] as string;
		pool[i] = pool[j] as string;
		pool[j] = tmp;
	}
	return pool.slice(0, n);
}

const mentions = (ids: string[]): string =>
	ids.map((id) => `<@${id}>`).join(', ');

export function giveawayMessage(
	g: Giveaway,
	count: number,
): { embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] } {
	const ts = Math.floor(g.endsAt.getTime() / 1000);
	const embed = new EmbedBuilder().setTitle(g.prize);

	if (g.status === 'cancelled') {
		embed
			.setColor(COLORS.error)
			.setDescription('This giveaway was cancelled.')
			.setFooter({ text: `Giveaway #${g.id}` });
		return { embeds: [embed], components: [] };
	}

	const lines: string[] = [];
	if (g.status === 'open') {
		embed.setColor(COLORS.info);
		lines.push(
			'Click the button below to enter!',
			`Ends <t:${ts}:R> (<t:${ts}:f>)`,
			`Winners: ${g.winnerCount}`,
			`Hosted by <@${g.hostId}>`,
		);
		if (g.requiredRoleId) lines.push(`Required role: <@&${g.requiredRoleId}>`);
		if (g.requiredLevel !== null) {
			lines.push(`Required level: ${g.requiredLevel}`);
		}
	} else {
		embed.setColor(COLORS.success);
		lines.push(
			`Ended <t:${ts}:R>`,
			`Winners: ${g.winnerIds.length > 0 ? mentions(g.winnerIds) : 'none'}`,
			`Hosted by <@${g.hostId}>`,
		);
	}
	embed
		.setDescription(lines.join('\n'))
		.addFields({ name: 'Entries', value: String(count) })
		.setFooter({ text: `Giveaway #${g.id}` });

	const button = new ButtonBuilder()
		.setCustomId(`giveaway:enter:${g.id}`)
		.setLabel('Enter')
		.setStyle(ButtonStyle.Success)
		.setDisabled(g.status !== 'open');
	return {
		embeds: [embed],
		components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)],
	};
}

export function winnersAnnouncement(
	prize: string,
	winnerIds: string[],
): string {
	if (winnerIds.length === 0) {
		return `No valid entries, so nobody won **${prize}**.`;
	}
	return `Congratulations ${mentions(winnerIds)}! You won **${prize}**.`;
}

export function rerollAnnouncement(prize: string, winnerIds: string[]): string {
	if (winnerIds.length === 0) return 'No other valid entries to reroll.';
	const label = winnerIds.length === 1 ? 'New winner' : 'New winners';
	return `${label}: ${mentions(winnerIds)}! You won **${prize}**.`;
}
