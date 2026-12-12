import { describe, expect, it } from 'vitest';
import {
	counterName,
	countFor,
	createRenameLimiter,
	RENAME_WINDOW_MS,
	tempChannelName,
} from '../../../src/modules/voice/rules.js';

describe('tempChannelName', () => {
	it('formats a short name', () => {
		expect(tempChannelName('Ana')).toBe("Ana's channel");
	});
	it('cuts a long name to 100 chars and keeps the suffix', () => {
		const n = tempChannelName('x'.repeat(120));
		expect(n).toHaveLength(100);
		expect(n.endsWith("'s channel")).toBe(true);
	});
	it('does not leave a lone surrogate when cutting an emoji name', () => {
		const n = tempChannelName(`a${'😀'.repeat(60)}`);
		expect(n.length).toBeLessThanOrEqual(100);
		expect(n.slice(0, -"'s channel".length)).not.toMatch(/[\uD800-\uDBFF]$/);
		expect(n.endsWith("'s channel")).toBe(true);
	});
	it('falls back to Voice when empty', () => {
		expect(tempChannelName('')).toBe("Voice's channel");
	});
});

describe('counters', () => {
	it('names a counter', () => {
		expect(counterName('voice', 3)).toBe('In voice: 3');
	});
	it('counts per type', () => {
		const f = { memberCount: 10, botCount: 3, inVoice: 4, boosts: 2 };
		expect(countFor('members', f)).toBe(10);
		expect(countFor('humans', f)).toBe(7);
		expect(countFor('bots', f)).toBe(3);
		expect(countFor('voice', f)).toBe(4);
		expect(countFor('boosts', f)).toBe(2);
	});
	it('never returns negative humans', () => {
		expect(
			countFor('humans', {
				memberCount: 1,
				botCount: 5,
				inVoice: 0,
				boosts: 0,
			}),
		).toBe(0);
	});
});

describe('createRenameLimiter', () => {
	it('allows 2 then refuses with the remaining time', () => {
		const l = createRenameLimiter();
		expect(l.tryRename('a', 1000)).toEqual({ ok: true });
		expect(l.tryRename('a', 2000)).toEqual({ ok: true });
		expect(l.tryRename('a', 3000)).toEqual({
			ok: false,
			retryAfterMs: 1000 + RENAME_WINDOW_MS - 3000,
		});
	});
	it('does not count refusals and allows again after the window', () => {
		const l = createRenameLimiter();
		l.tryRename('a', 0);
		l.tryRename('a', 1);
		l.tryRename('a', 5);
		expect(l.tryRename('a', RENAME_WINDOW_MS - 1)).toEqual({
			ok: false,
			retryAfterMs: 1,
		});
		expect(l.tryRename('a', RENAME_WINDOW_MS + 1)).toEqual({ ok: true });
	});
	it('allows again at exactly the window boundary', () => {
		const l = createRenameLimiter();
		l.tryRename('a', 0);
		l.tryRename('a', 0);
		expect(l.tryRename('a', RENAME_WINDOW_MS - 1).ok).toBe(false);
		expect(l.tryRename('a', RENAME_WINDOW_MS)).toEqual({ ok: true });
	});
	it('keeps channels independent', () => {
		const l = createRenameLimiter();
		l.tryRename('a', 0);
		l.tryRename('a', 0);
		expect(l.tryRename('b', 0)).toEqual({ ok: true });
	});
	it('forget resets', () => {
		const l = createRenameLimiter();
		l.tryRename('a', 0);
		l.tryRename('a', 0);
		l.forget('a');
		expect(l.tryRename('a', 0)).toEqual({ ok: true });
	});
});
