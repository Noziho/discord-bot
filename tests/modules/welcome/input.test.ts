import { describe, expect, it } from 'vitest';
import { UserError } from '../../../src/core/errors.js';
import {
	cleanImageUrl,
	cleanTemplate,
} from '../../../src/modules/welcome/input.js';

describe('cleanTemplate', () => {
	it('trims the text', () => {
		expect(cleanTemplate('  hi {user}  ')).toBe('hi {user}');
	});
	it('refuses whitespace-only text', () => {
		expect(() => cleanTemplate('   \n ')).toThrow(UserError);
	});
});

describe('cleanImageUrl', () => {
	it('accepts http and https URLs', () => {
		expect(cleanImageUrl('https://a.b/c.png')).toBe('https://a.b/c.png');
		expect(cleanImageUrl('http://a.b/c.png')).toBe('http://a.b/c.png');
	});
	it('refuses other protocols and garbage', () => {
		expect(() => cleanImageUrl('ftp://a.b/c.png')).toThrow(UserError);
		expect(() => cleanImageUrl('file:///etc/passwd')).toThrow(UserError);
		expect(() => cleanImageUrl('not a url')).toThrow(UserError);
	});
	it('refuses URLs over 500 characters', () => {
		expect(() => cleanImageUrl(`https://a.b/${'x'.repeat(500)}`)).toThrow(
			UserError,
		);
	});
});
