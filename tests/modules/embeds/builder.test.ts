import { describe, expect, it } from 'vitest';
import { COLORS } from '../../../src/core/embeds.js';
import {
	buildCustomEmbed,
	embedToFields,
	parseColor,
	parseMessageLink,
} from '../../../src/modules/embeds/builder.js';

const G = '111111111111111111';
const C = '222222222222222222';
const M = '333333333333333333';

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

describe('buildCustomEmbed', () => {
	it('requires a title or a description', () => {
		expect(buildCustomEmbed({ title: '  ', description: '' })).toEqual({
			ok: false,
			error: 'An embed needs a title or a description.',
		});
	});

	it('rejects an invalid color', () => {
		expect(buildCustomEmbed({ title: 'Hi', color: 'red' })).toEqual({
			ok: false,
			error: 'Invalid color (use a hex code like #5865F2).',
		});
	});

	it('rejects a non-http image', () => {
		expect(buildCustomEmbed({ title: 'Hi', image: 'ftp://x/y.png' })).toEqual({
			ok: false,
			error: 'The image must be an http(s) URL.',
		});
	});

	it('builds a full embed and truncates the title', () => {
		const ok = buildCustomEmbed({
			title: 'T'.repeat(300),
			description: 'Body',
			color: '#57F287',
			image: 'https://x/y.png',
			footer: 'F',
		});
		expect(ok.ok).toBe(true);
		if (ok.ok) {
			const j = ok.embed.toJSON();
			expect(j.title).toHaveLength(256);
			expect(j.color).toBe(0x57f287);
			expect(j.image?.url).toBe('https://x/y.png');
			expect(j.footer?.text).toBe('F');
		}
	});

	it('defaults the color to info', () => {
		const def = buildCustomEmbed({ description: 'x' });
		expect(def.ok).toBe(true);
		if (def.ok) expect(def.embed.toJSON().color).toBe(COLORS.info);
	});
});

describe('embedToFields', () => {
	it('maps an embed to form fields', () => {
		expect(
			embedToFields({
				title: 'T',
				description: null,
				color: 0x57f287,
				image: { url: 'https://x/y.png' },
				footer: null,
			}),
		).toEqual({
			title: 'T',
			description: '',
			color: '#57F287',
			image: 'https://x/y.png',
			footer: '',
		});
	});

	it('returns empty strings for missing values', () => {
		expect(embedToFields({})).toEqual({
			title: '',
			description: '',
			color: '',
			image: '',
			footer: '',
		});
	});
});
