import { describe, expect, it } from 'vitest';
import { levelFromXp, xpToNext } from '../../src/core/level-math.js';

describe('level-math', () => {
	it('uses 5n² + 50n + 100', () => {
		expect(xpToNext(0)).toBe(100);
		expect(xpToNext(1)).toBe(155);
		expect(xpToNext(10)).toBe(1100);
	});
	it('computes levels at the boundaries', () => {
		expect(levelFromXp(0)).toEqual({
			level: 0,
			xpIntoLevel: 0,
			xpForNext: 100,
		});
		expect(levelFromXp(99)).toEqual({
			level: 0,
			xpIntoLevel: 99,
			xpForNext: 100,
		});
		expect(levelFromXp(100)).toEqual({
			level: 1,
			xpIntoLevel: 0,
			xpForNext: 155,
		});
		expect(levelFromXp(255)).toEqual({
			level: 2,
			xpIntoLevel: 0,
			xpForNext: 220,
		});
		expect(levelFromXp(-5).level).toBe(0);
		expect(levelFromXp(10_000_000).level).toBeGreaterThan(100);
	});
});
