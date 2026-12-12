import type { autoresponseModes } from '../../db/schema.js';

export type AutoresponseMode = (typeof autoresponseModes)[number];

export function matchesTrigger(
	content: string,
	trigger: string,
	mode: AutoresponseMode,
): boolean {
	const c = content.trim().toLowerCase();
	const t = trigger.trim().toLowerCase();
	if (mode === 'exact') return c === t;
	if (mode === 'starts-with') return c.startsWith(t);
	return c.includes(t);
}

/** Rows must be sorted by id: the first match wins. */
export function findAutoresponse<
	T extends { trigger: string; mode: AutoresponseMode },
>(rows: T[], content: string): T | null {
	return rows.find((r) => matchesTrigger(content, r.trigger, r.mode)) ?? null;
}
