export type CooldownResult = { ok: true } | { ok: false; retryAfterMs: number };

export function createCooldown(ms: number): {
	/** Like tryConsume, but never records the use. */
	check(key: string, now?: number): CooldownResult;
	tryConsume(key: string, now?: number): CooldownResult;
} {
	const last = new Map<string, number>();
	const check = (key: string, now: number): CooldownResult => {
		const previous = last.get(key);
		if (previous !== undefined && now - previous < ms) {
			return { ok: false, retryAfterMs: ms - (now - previous) };
		}
		return { ok: true };
	};
	return {
		check: (key, now = Date.now()) => check(key, now),
		tryConsume(key, now = Date.now()) {
			const result = check(key, now);
			if (result.ok) last.set(key, now);
			return result;
		},
	};
}
