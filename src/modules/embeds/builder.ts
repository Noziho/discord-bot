import { EmbedBuilder } from 'discord.js';
import { COLORS } from '../../core/embeds.js';
import { truncate } from '../../core/text.js';

export type EmbedFields = {
	title?: string;
	description?: string;
	color?: string;
	image?: string;
	footer?: string;
};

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

function isHttpUrl(value: string): boolean {
	if (!/^https?:\/\//i.test(value)) return false;
	try {
		new URL(value);
		return true;
	} catch {
		return false;
	}
}

/** Validates raw form fields and builds the embed. */
export function buildCustomEmbed(
	f: EmbedFields,
): { ok: true; embed: EmbedBuilder } | { ok: false; error: string } {
	const title = f.title?.trim() ?? '';
	const description = f.description?.trim() ?? '';
	const colorRaw = f.color?.trim() ?? '';
	const image = f.image?.trim() ?? '';
	const footer = f.footer?.trim() ?? '';

	if (!title && !description) {
		return { ok: false, error: 'An embed needs a title or a description.' };
	}

	let color: number = COLORS.info;
	if (colorRaw) {
		const parsed = parseColor(colorRaw);
		if (parsed === null) {
			return {
				ok: false,
				error: 'Invalid color (use a hex code like #5865F2).',
			};
		}
		color = parsed;
	}

	if (image && !isHttpUrl(image)) {
		return { ok: false, error: 'The image must be an http(s) URL.' };
	}

	const embed = new EmbedBuilder().setColor(color);
	if (title) embed.setTitle(truncate(title, 256));
	if (description) embed.setDescription(truncate(description, 4096));
	if (image) embed.setImage(image);
	if (footer) embed.setFooter({ text: truncate(footer, 2048) });
	return { ok: true, embed };
}

/** Converts an existing embed back to form field strings for editing. */
export function embedToFields(e: {
	title?: string | null;
	description?: string | null;
	color?: number | null;
	image?: { url: string } | null;
	footer?: { text: string } | null;
}): EmbedFields {
	return {
		title: e.title ?? '',
		description: e.description ?? '',
		color:
			e.color == null
				? ''
				: `#${e.color.toString(16).padStart(6, '0').toUpperCase()}`,
		image: e.image?.url ?? '',
		footer: e.footer?.text ?? '',
	};
}
