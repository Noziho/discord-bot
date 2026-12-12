import { describe, expect, it } from 'vitest';
import { UserError } from '../../src/core/errors.js';
import {
	checkLinkTarget,
	formatColor,
	parseColor,
	parseId,
	parseMessageLink,
} from '../../src/core/parse.js';

const G = '123456789012345678';
const C = '223456789012345678';
const M = '323456789012345678';

describe('parseColor', () => {
	it('accepts hex with or without hash, any case, trimmed', () => {
		expect(parseColor('#5865F2')).toBe(0x5865f2);
		expect(parseColor(' 5865f2 ')).toBe(0x5865f2);
	});

	it('rejects invalid input', () => {
		for (const bad of [
			'',
			'#12345',
			'blue',
			'#GGGGGG',
			'#1234567',
			'##123456',
		]) {
			expect(parseColor(bad)).toBeNull();
		}
	});
});

describe('formatColor', () => {
	it('formats colors as #RRGGBB', () => {
		expect(formatColor(0xff5733)).toBe('#FF5733');
		expect(formatColor(0x0000ff)).toBe('#0000FF');
	});
});

describe('parseMessageLink', () => {
	it('parses valid links on all hosts', () => {
		expect(
			parseMessageLink(`https://discord.com/channels/${G}/${C}/${M}`),
		).toEqual({ guildId: G, channelId: C, messageId: M });
		for (const host of [
			'ptb.discord.com',
			'canary.discord.com',
			'discordapp.com',
		]) {
			expect(
				parseMessageLink(`https://${host}/channels/${G}/${C}/${M}`),
			).not.toBeNull();
		}
	});

	it('rejects invalid links', () => {
		for (const bad of [
			'',
			'hello',
			'https://example.com/channels/1/2/3',
			`https://discord.com/channels/@me/${C}/${M}`,
			`https://discord.com/channels/${G}/${C}`,
			`https://discord.com/channels/1/${C}/${M}`,
		]) {
			expect(parseMessageLink(bad)).toBeNull();
		}
	});
});

describe('checkLinkTarget', () => {
	it('returns the parsed link for this guild', () => {
		expect(
			checkLinkTarget(`https://discord.com/channels/${G}/${C}/${M}`, G),
		).toEqual({ guildId: G, channelId: C, messageId: M });
	});

	it('rejects an invalid link', () => {
		expect(() => checkLinkTarget('nope', G)).toThrow('Invalid message link.');
	});

	it('rejects a link from another server', () => {
		const fn = () =>
			checkLinkTarget(
				`https://discord.com/channels/999999999999999999/${C}/${M}`,
				G,
			);
		expect(fn).toThrow(UserError);
		expect(fn).toThrow('That message is not in this server.');
	});
});

describe('parseId', () => {
	it('accepts positive integers only', () => {
		expect(parseId('42')).toBe(42);
		for (const bad of [
			'0',
			'-1',
			'01',
			'1e3',
			'abc',
			'',
			'12345678901234567890',
			'9999999999999999',
		]) {
			expect(parseId(bad)).toBeNull();
		}
		expect(parseId(undefined)).toBeNull();
	});
});
