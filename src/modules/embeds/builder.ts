import { EmbedBuilder } from 'discord.js';
import { COLORS } from '../../core/embeds.js';
import { formatColor, parseColor } from '../../core/parse.js';
import { truncate } from '../../core/text.js';

export type EmbedFields = {
	title?: string;
	description?: string;
	color?: string;
	image?: string;
	footer?: string;
};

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
		color: e.color == null ? '' : formatColor(e.color),
		image: e.image?.url ?? '',
		footer: e.footer?.text ?? '',
	};
}
