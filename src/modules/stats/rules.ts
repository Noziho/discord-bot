export const PERIODS = { '7d': 7, '30d': 30, '90d': 90 } as const;
export type Period = keyof typeof PERIODS;

export const RETENTION_DAYS = 365;

const DAY_MS = 86_400_000;

/** UTC date as YYYY-MM-DD. */
export function dayKey(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

/** n day keys, oldest first, ending today. UTC has no DST so steps are exact. */
export function lastDays(n: number, now: number): string[] {
	return Array.from({ length: n }, (_, i) =>
		dayKey(now - (n - 1 - i) * DAY_MS),
	);
}

export function fillDays<T extends { day: string }>(
	rows: T[],
	days: string[],
	zero: Omit<T, 'day'>,
): T[] {
	const byDay = new Map(rows.map((r) => [r.day, r]));
	return days.map((day) => byDay.get(day) ?? ({ ...zero, day } as T));
}

export function cutoffDay(now: number): string {
	return dayKey(now - RETENTION_DAYS * DAY_MS);
}

/** Members to credit one voice minute: not bots, in a channel, not in the AFK channel. */
export function countVoiceMinutes(
	states: Iterable<{ userId: string; channelId: string | null; bot: boolean }>,
	afkChannelId: string | null,
): string[] {
	const ids: string[] = [];
	for (const s of states) {
		if (s.bot || !s.channelId || s.channelId === afkChannelId) continue;
		ids.push(s.userId);
	}
	return ids;
}
