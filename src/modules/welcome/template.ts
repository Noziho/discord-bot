import { truncate } from '../../core/text.js';

export type TemplateVars = {
	userId: string;
	username: string;
	server: string;
	count: number;
};

const MAX_MESSAGE_LENGTH = 2000;

/** Replaces {user}, {username}, {server} and {count} in a single pass; unknown variables are kept. */
export function renderTemplate(template: string, v: TemplateVars): string {
	const values: Record<string, string> = {
		user: `<@${v.userId}>`,
		username: v.username,
		server: v.server,
		count: String(v.count),
	};
	const out = template.replace(
		/\{(user|username|server|count)\}/g,
		(_m, key: string) => values[key] ?? _m,
	);
	return truncate(out, MAX_MESSAGE_LENGTH);
}
