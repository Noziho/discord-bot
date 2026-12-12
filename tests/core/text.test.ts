import { describe, expect, it } from 'vitest';
import { fillVariables, truncate } from '../../src/core/text.js';

describe('truncate', () => {
	it('returns text unchanged when within max', () => {
		expect(truncate('abc', 5)).toBe('abc');
	});
	it('truncates with an ellipsis', () => {
		expect(truncate('a'.repeat(600), 512)).toHaveLength(512);
		expect(truncate('a'.repeat(600), 512).endsWith('…')).toBe(true);
	});
});

describe('fillVariables', () => {
	const v = { userId: '1', server: 'Srv' };
	it('replaces both variables and leaves other braces', () => {
		expect(fillVariables('{user} in {server} {other} {user}', v)).toBe(
			'<@1> in Srv {other} <@1>',
		);
	});
	it('caps at 2000 characters', () => {
		expect(fillVariables('a'.repeat(3000), v)).toHaveLength(2000);
	});
});
