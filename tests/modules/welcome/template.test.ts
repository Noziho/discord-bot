import { describe, expect, it } from 'vitest';
import { renderTemplate } from '../../../src/modules/welcome/template.js';

const v = { userId: '1', username: 'alice', server: 'Cool', count: 42 };

describe('renderTemplate', () => {
	it('replaces every variable and leaves unknown ones', () => {
		expect(
			renderTemplate(
				'Hi {user} ({username}) — {server} #{count} {user} {nope}',
				v,
			),
		).toBe('Hi <@1> (alice) — Cool #42 <@1> {nope}');
	});

	it('truncates the result to 2000 characters', () => {
		expect(
			renderTemplate('{username}'.repeat(500), v).length,
		).toBeLessThanOrEqual(2000);
	});

	it('does not expand variables found inside substituted values', () => {
		const tricky = { ...v, username: '{server}' };
		expect(renderTemplate('{username} / {server}', tricky)).toBe(
			'{server} / Cool',
		);
	});
});
