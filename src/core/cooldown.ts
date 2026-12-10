export type CooldownResult = { ok: true } | { ok: false; retryAfterMs: number };

export function createCooldown(ms: number): {
	tryConsume(key: string, now?: number): CooldownResult;
} {
	const last = new Map<string, number>();
	return {
		tryConsume(key, now = Date.now()) {
			const previous = last.get(key);
			if (previous !== undefined && now - previous < ms) {
				return { ok: false, retryAfterMs: ms - (now - previous) };
			}
			last.set(key, now);
			return { ok: true };
		},
	};
}
