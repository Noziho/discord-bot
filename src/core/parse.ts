import { UserError } from './errors.js';

export type MessageLink = {
	guildId: string;
	channelId: string;
	messageId: string;
};

const HEX_COLOR = /^#?([0-9a-fA-F]{6})$/;
const LINK_HOSTS = new Set([
	'discord.com',
	'ptb.discord.com',
	'canary.discord.com',
	'discordapp.com',
]);
const SNOWFLAKE = /^\d{17,20}$/;

/** Parses `#RRGGBB` or `RRGGBB` into a number; null if invalid. */
export function parseColor(input: string): number | null {
	const match = HEX_COLOR.exec(input.trim());
	return match?.[1] ? Number.parseInt(match[1], 16) : null;
}

/** Formats a color number as `#RRGGBB` (always 6 digits, uppercase). */
export function formatColor(n: number): string {
	return `#${n.toString(16).padStart(6, '0').toUpperCase()}`;
}

/** Parses a Discord guild message link; DM links (@me) are rejected. */
export function parseMessageLink(link: string): MessageLink | null {
	let url: URL;
	try {
		url = new URL(link.trim());
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
	if (!LINK_HOSTS.has(url.hostname.toLowerCase())) return null;
	const parts = url.pathname.split('/').filter((p) => p.length > 0);
	if (parts.length !== 4 || parts[0] !== 'channels') return null;
	const [, guildId, channelId, messageId] = parts as [
		string,
		string,
		string,
		string,
	];
	if (![guildId, channelId, messageId].every((id) => SNOWFLAKE.test(id))) {
		return null;
	}
	return { guildId, channelId, messageId };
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

/** Parses a positive safe-integer id from a custom id part. */
export function parseId(raw: string | undefined): number | null {
	if (raw === undefined || !/^[1-9]\d{0,15}$/.test(raw)) return null;
	const n = Number(raw);
	return Number.isSafeInteger(n) ? n : null;
}
