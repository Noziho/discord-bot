import { describe, expect, it } from 'vitest';
import { createCooldown } from '../../src/core/cooldown.js';

describe('createCooldown', () => {
	it('limits per key', () => {
		const cd = createCooldown(60_000);
		expect(cd.tryConsume('u1', 0)).toEqual({ ok: true });
		expect(cd.tryConsume('u1', 10_000)).toEqual({
			ok: false,
			retryAfterMs: 50_000,
		});
		expect(cd.tryConsume('u2', 10_000)).toEqual({ ok: true });
		expect(cd.tryConsume('u1', 60_000)).toEqual({ ok: true });
	});
});
