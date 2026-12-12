import { describe, expect, it } from 'vitest';
import { parseEmojiInput, reactionKey } from '../../src/core/emoji.js';

describe('parseEmojiInput', () => {
	it('parses emojis', () => {
		expect(parseEmojiInput('<:pog:123456789012345678>')).toEqual({
			key: '123456789012345678',
			value: '<:pog:123456789012345678>',
		});
		expect(parseEmojiInput('<a:spin:123>')).toEqual({
			key: '123',
			value: '<a:spin:123>',
		});
		expect(parseEmojiInput(' 👍 ')).toEqual({ key: '👍', value: '👍' });
		expect(parseEmojiInput('abc')).toBeNull();
		expect(parseEmojiInput('')).toBeNull();
		expect(parseEmojiInput('👍 👍')).toBeNull();
	});
});

describe('reactionKey', () => {
	it('keys reactions by id, then name', () => {
		expect(reactionKey({ id: '1', name: 'pog' })).toBe('1');
		expect(reactionKey({ id: null, name: '👍' })).toBe('👍');
		expect(reactionKey({ id: null, name: null })).toBeNull();
	});
});
