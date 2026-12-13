import { describe, expect, it } from 'vitest';
import { niceMax } from '../../src/core/chart-scale.js';

describe('niceMax', () => {
	it.each([
		[0, 1],
		[7, 10],
		[12, 20],
		[45, 50],
		[100, 100],
		[101, 200],
	])('niceMax(%d) = %d', (input, out) => {
		expect(niceMax(input)).toBe(out);
	});
});
