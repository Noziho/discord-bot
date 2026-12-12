export function truncate(text: string, max: number): string {
	if (text.length <= max) return text;
	return `${text.slice(0, max - 1)}…`;
}

/** Replaces {user} and {server} in one pass; other braces stay as they are. */
export function fillVariables(
	text: string,
	v: { userId: string; server: string },
): string {
	return truncate(
		text.replace(/\{(user|server)\}/g, (_, k: string) =>
			k === 'user' ? `<@${v.userId}>` : v.server,
		),
		2000,
	);
}
