import { EmbedBuilder } from 'discord.js';
import { createCooldown } from '../../core/cooldown.js';
import { formatDuration } from '../../core/duration.js';
import { COLORS } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import { truncate } from '../../core/text.js';
import type { AutomodAction, AutomodFilter, AutomodSettings } from './store.js';

export const FILTER_LABELS: Record<AutomodFilter, string> = {
	words: 'Banned words',
	invites: 'Discord invites',
	links: 'Links',
	spam: 'Spam',
	mentions: 'Mass mentions',
	caps: 'Caps',
	repeat: 'Repeated messages',
};

export type MessageFacts = { content: string; mentionCount: number };
type Activity = { spam: boolean; repeat: boolean };

const SPAM_WINDOW_MS = 5000;
const SPAM_MAX = 5;
const REPEAT_WINDOW_MS = 60_000;
const MAX_MENTIONS = 5;

let wordCache: { key: string; re: RegExp | null } | undefined;

export function findBannedWord(
	content: string,
	words: string[],
): string | null {
	const key = words.join('\n');
	if (wordCache?.key !== key) {
		const parts = words.map((w) =>
			w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'),
		);
		wordCache = {
			key,
			re:
				parts.length === 0
					? null
					: new RegExp(
							`(?<![\\p{L}\\p{N}_])(?:${parts.join('|')})(?![\\p{L}\\p{N}_])`,
							'iu',
						),
		};
	}
	const m = wordCache.re?.exec(content.replace(/[\u200B-\u200D\uFEFF]/g, ''));
	if (!m) return null;
	const hit = m[0].toLowerCase().replace(/\s+/g, ' ');
	return (
		words.find((w) => w.toLowerCase().replace(/\s+/g, ' ') === hit) ?? m[0]
	);
}

const INVITE_RE =
	/(?<![a-z0-9-])(?:discord\.gg|discord(?:app)?\.com\/invite)\/[a-z0-9-]+/i;

export function hasInvite(content: string): boolean {
	return INVITE_RE.test(content);
}

export const BUILTIN_ALLOWED_DOMAINS = [
	'tenor.com',
	'discord.com',
	'discordapp.com',
	'discordapp.net',
];

export function findBlockedLink(
	content: string,
	allowedDomains: string[],
): string | null {
	const urls =
		/https?:\/\/(?:[^\s/?#@\\]*@)?([\p{L}\p{N}.-]+)(?::\d*)?([^\s<>]*)/giu;
	const covers = (list: string[], host: string) =>
		list.some((d) => host === d || host.endsWith(`.${d}`));
	for (const m of content.matchAll(urls)) {
		const host = (m[1] as string).replace(/^\.+|\.+$/g, '').toLowerCase();
		const path = (m[2] as string).toLowerCase();
		const isInvite =
			host === 'discord.gg' ||
			(/^(?:www\.)?discord(?:app)?\.com$/.test(host) &&
				path.startsWith('/invite/'));
		// Built-ins never cover an invite: only an explicit admin entry does.
		if (covers(allowedDomains, host)) continue;
		if (!isInvite && covers(BUILTIN_ALLOWED_DOMAINS, host)) continue;
		return host;
	}
	return null;
}

export function normalizeDomain(input: string): string | null {
	const domain = input
		.trim()
		.toLowerCase()
		.replace(/^https?:\/\//, '')
		.replace(/^www\./, '')
		.replace(/[/?#].*$/, '')
		.replace(/:\d*$/, '');
	return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) ? domain : null;
}

export function parseWordList(input: string): string[] {
	const words = input
		.split(',')
		.map((w) => w.trim())
		.filter((w) => w !== '');
	if (words.some((w) => w.includes('|'))) {
		throw new UserError('A banned word cannot contain "|".');
	}
	if (words.some((w) => w.length > 50)) {
		throw new UserError('A banned word can be at most 50 characters.');
	}
	return words;
}

export function isCaps(content: string): boolean {
	content = content.replace(/<a?:\w+:\d+>|<@!?\d+>|<@&\d+>|<#\d+>/g, '');
	let letters = 0;
	let upper = 0;
	for (const ch of content) {
		if (ch.toLowerCase() === ch.toUpperCase()) continue; // no case: digit, emoji, CJK
		letters++;
		if (ch === ch.toUpperCase()) upper++;
	}
	return letters > 10 && upper / letters > 0.7;
}

export function createActivityTracker(): {
	record(key: string, content: string, now: number): Activity;
	size(): number;
} {
	const seen = new Map<string, { at: number; text: string }[]>();
	return {
		size: () => seen.size,
		record(key, content, now) {
			for (const [k, list] of seen) {
				const newest = list[list.length - 1];
				if (!newest || now - newest.at > REPEAT_WINDOW_MS) seen.delete(k);
			}
			const text = content.toLowerCase().replace(/\s+/g, ' ').trim();
			const entries = (seen.get(key) ?? []).filter(
				(e) => now - e.at <= REPEAT_WINDOW_MS,
			);
			const spam =
				entries.filter((e) => now - e.at < SPAM_WINDOW_MS).length + 1 >
				SPAM_MAX;
			const repeat =
				text.length >= 5 && entries.filter((e) => e.text === text).length >= 2;
			entries.push({ at: now, text });
			seen.set(key, entries);
			return { spam, repeat };
		},
	};
}

// Not the schema's FILTERS order: mentions and caps come before spam.
const DETECT_ORDER: readonly AutomodFilter[] = [
	'words',
	'invites',
	'links',
	'mentions',
	'caps',
	'spam',
	'repeat',
];

export function detect(
	settings: AutomodSettings,
	facts: MessageFacts,
	activity: Activity | null,
): AutomodFilter | null {
	const triggers: Record<AutomodFilter, () => boolean> = {
		words: () => findBannedWord(facts.content, settings.words) !== null,
		invites: () => hasInvite(facts.content),
		links: () =>
			findBlockedLink(facts.content, settings.allowedDomains) !== null,
		mentions: () => facts.mentionCount > MAX_MENTIONS,
		caps: () => isCaps(facts.content),
		spam: () => activity?.spam === true,
		repeat: () => activity?.repeat === true,
	};
	return (
		DETECT_ORDER.find((f) => settings.rules[f].enabled && triggers[f]()) ?? null
	);
}

export function createSanctionGate(ms = 10_000): {
	tryConsume(key: string, now: number): boolean;
} {
	const cooldown = createCooldown(ms);
	return { tryConsume: (key, now) => cooldown.tryConsume(key, now).ok };
}

export function automodDmText(
	serverName: string,
	filter: AutomodFilter,
	action: 'warn' | 'timeout',
	timeoutSeconds: number,
): string {
	const head = `Your message in **${serverName}** was removed by AutoMod (${FILTER_LABELS[filter]}).`;
	return action === 'warn'
		? `${head} You received a warning.`
		: `${head} You have been timed out for ${formatDuration(timeoutSeconds)}.`;
}

export function automodLogEmbed(
	input: {
		userId: string;
		deleted: boolean;
		channelId: string;
		filter: AutomodFilter;
		content: string;
		caseNumber: number | null;
		problems: string[];
	} & (
		| { action: 'timeout'; timeoutSeconds: number }
		| {
				action: Exclude<AutomodAction, 'timeout'> | 'delete-only';
				timeoutSeconds?: undefined;
		  }
	),
): EmbedBuilder {
	const head = input.deleted ? 'Deleted' : 'Not deleted';
	const n = input.caseNumber === null ? '' : ` (case #${input.caseNumber})`;
	const action =
		input.action === 'warn'
			? `${head} + warning${n}`
			: input.action === 'timeout'
				? `${head} + timeout ${formatDuration(input.timeoutSeconds)}${n}`
				: head;
	const embed = new EmbedBuilder()
		.setColor(COLORS.warning)
		.setTitle(`AutoMod — ${FILTER_LABELS[input.filter]}`)
		.addFields(
			{ name: 'Member', value: `<@${input.userId}> (${input.userId})` },
			{ name: 'Channel', value: `<#${input.channelId}>` },
			{ name: 'Action', value: action },
			{
				name: 'Message',
				value:
					input.content === '' ? '*(empty)*' : truncate(input.content, 1024),
			},
		);
	if (input.problems.length > 0) {
		embed.addFields({
			name: 'Problems',
			value: truncate(input.problems.join('\n'), 1024),
		});
	}
	return embed;
}
