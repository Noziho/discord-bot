import { describe, expect, it } from 'vitest';
import {
	findAutoresponse,
	matchesTrigger,
} from '../../../src/modules/autoresponder/rules.js';

describe('matchesTrigger', () => {
	it('handles each mode', () => {
		expect(matchesTrigger('say hello there', 'hello', 'contains')).toBe(true);
		expect(matchesTrigger('hello there', 'hello', 'starts-with')).toBe(true);
		expect(matchesTrigger('say hello', 'hello', 'starts-with')).toBe(false);
		expect(matchesTrigger('hello', 'hello', 'exact')).toBe(true);
	});
	it('ignores case and surrounding spaces', () => {
		expect(matchesTrigger('  HeLLo ', ' hello', 'exact')).toBe(true);
	});
	it('exact does not match longer text', () => {
		expect(matchesTrigger('hello there', 'hello', 'exact')).toBe(false);
	});
});

describe('findAutoresponse', () => {
	const rows = [
		{ id: 1, trigger: 'hi', mode: 'exact' as const },
		{ id: 2, trigger: 'hi', mode: 'contains' as const },
		{ id: 3, trigger: 'hi', mode: 'starts-with' as const },
	];
	it('returns the oldest match', () => {
		expect(findAutoresponse(rows, 'hi')?.id).toBe(1);
		expect(findAutoresponse(rows, 'hi all')?.id).toBe(2);
	});
	it('returns null without a match', () => {
		expect(findAutoresponse(rows, 'bye')).toBeNull();
	});
});
