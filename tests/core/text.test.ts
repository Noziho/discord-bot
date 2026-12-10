import { describe, expect, it } from 'vitest';
import { truncate } from '../../src/core/text.js';

describe('truncate', () => {
	it('returns text unchanged when within max', () => {
		expect(truncate('abc', 5)).toBe('abc');
	});
	it('truncates with an ellipsis', () => {
		expect(truncate('a'.repeat(600), 512)).toHaveLength(512);
		expect(truncate('a'.repeat(600), 512).endsWith('…')).toBe(true);
	});
});
