import { UserError } from '../../core/errors.js';

export const MAX_TEMPLATE_LENGTH = 1500;
export const MAX_URL_LENGTH = 500;

/** Trims a message template and refuses blank ones. */
export function cleanTemplate(raw: string): string {
	const text = raw.trim();
	if (text.length === 0) throw new UserError("The message can't be empty.");
	return text;
}

/** Validates an http(s) URL of at most 500 characters. */
export function cleanImageUrl(raw: string): string {
	const url = raw.trim();
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		throw new UserError('Invalid URL.');
	}
	if (
		(parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
		url.length > MAX_URL_LENGTH
	) {
		throw new UserError('Invalid URL.');
	}
	return url;
}
