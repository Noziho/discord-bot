import type { CounterType } from './store.js';

export const RENAME_LIMIT = 2;
export const RENAME_WINDOW_MS = 600_000;
export const CREATE_COOLDOWN_MS = 10_000;
export const COUNTER_REFRESH_MS = 600_000;
export const MAX_USER_LIMIT = 99;

const SUFFIX = "'s channel";
const MAX_NAME = 100;

export function tempChannelName(displayName: string): string {
	const base = displayName.trim() === '' ? 'Voice' : displayName;
	// Drop a high surrogate left alone by the cut.
	const cut = base
		.slice(0, MAX_NAME - SUFFIX.length)
		.replace(/[\uD800-\uDBFF]$/, '');
	return `${cut}${SUFFIX}`;
}

export const COUNTER_LABELS: Record<CounterType, string> = {
	members: 'Members',
	humans: 'Humans',
	bots: 'Bots',
	voice: 'In voice',
	boosts: 'Boosts',
};

export function counterName(type: CounterType, count: number): string {
	return `${COUNTER_LABELS[type]}: ${count}`;
}

export type GuildFacts = {
	memberCount: number;
	botCount: number;
	inVoice: number;
	boosts: number;
};

export function countFor(type: CounterType, facts: GuildFacts): number {
	switch (type) {
		case 'members':
			return facts.memberCount;
		case 'humans':
			return Math.max(0, facts.memberCount - facts.botCount);
		case 'bots':
			return facts.botCount;
		case 'voice':
			return facts.inVoice;
		case 'boosts':
			return facts.boosts;
	}
}

export function createRenameLimiter(): {
	tryRename(
		channelId: string,
		now: number,
	): { ok: true } | { ok: false; retryAfterMs: number };
	forget(channelId: string): void;
} {
	const accepted = new Map<string, number[]>();
	return {
		tryRename(channelId, now) {
			const recent = (accepted.get(channelId) ?? []).filter(
				(t) => t + RENAME_WINDOW_MS > now,
			);
			if (recent.length >= RENAME_LIMIT) {
				accepted.set(channelId, recent);
				return {
					ok: false,
					retryAfterMs: (recent[0] as number) + RENAME_WINDOW_MS - now,
				};
			}
			recent.push(now);
			accepted.set(channelId, recent);
			return { ok: true };
		},
		forget(channelId) {
			accepted.delete(channelId);
		},
	};
}
