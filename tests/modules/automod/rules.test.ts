import { describe, expect, it } from 'vitest';
import { UserError } from '../../../src/core/errors.js';
import {
	automodDmText,
	automodLogEmbed,
	createActivityTracker,
	createSanctionGate,
	detect,
	findBannedWord,
	findBlockedLink,
	hasInvite,
	isCaps,
	normalizeDomain,
	parseWordList,
} from '../../../src/modules/automod/rules.js';
import {
	type AutomodSettings,
	FILTERS,
} from '../../../src/modules/automod/store.js';

function settings(enabled: string[], extra: Partial<AutomodSettings> = {}) {
	const rules = {} as AutomodSettings['rules'];
	for (const f of FILTERS) {
		rules[f] = {
			enabled: enabled.includes(f),
			action: 'delete',
			timeoutSeconds: 600,
		};
	}
	return {
		words: [],
		allowedDomains: [],
		exemptRoleIds: [],
		exemptChannelIds: [],
		rules,
		...extra,
	} as AutomodSettings;
}

describe('findBannedWord', () => {
	it('matches whole words case-insensitively', () => {
		expect(findBannedWord('you ass!', ['ass'])).toBe('ass');
		expect(findBannedWord('class', ['ass'])).toBeNull();
		expect(findBannedWord('ASS', ['ass'])).toBe('ass');
	});
	it('matches after an apostrophe', () => {
		expect(findBannedWord("l'ass", ['ass'])).toBe('ass');
	});
	it('treats metacharacters literally', () => {
		expect(findBannedWord('a.b', ['a.b'])).toBe('a.b');
		expect(findBannedWord('axb', ['a.b'])).toBeNull();
		expect(findBannedWord('x *bad* y', ['*bad*'])).toBe('*bad*');
	});
});

describe('hasInvite', () => {
	it('detects invite links', () => {
		expect(hasInvite('discord.gg/abc')).toBe(true);
		expect(hasInvite('https://discord.com/invite/abc')).toBe(true);
		expect(hasInvite('discordapp.com/invite/abc')).toBe(true);
		expect(hasInvite('discord.com/channels/1/2')).toBe(false);
	});
});

describe('findBlockedLink edge cases', () => {
	it('ignores trailing punctuation and markdown around the host', () => {
		for (const text of [
			'see https://youtube.com.',
			'(https://youtube.com)',
			'`https://youtube.com`',
			'https://youtube.com,',
			'||https://youtube.com||',
		]) {
			expect(findBlockedLink(text, ['youtube.com'])).toBeNull();
		}
	});
	it('ends the host at a backslash', () => {
		expect(
			findBlockedLink('https://evil.com\\@youtube.com', ['youtube.com']),
		).toBe('evil.com');
	});
	it('does not let a fake invite path hide a link', () => {
		expect(findBlockedLink('https://evil.com/discord.gg/x', [])).toBe(
			'evil.com',
		);
	});
	it('blocks invite URLs unless explicitly allowed', () => {
		expect(findBlockedLink('HTTPS://DISCORD.GG/X', [])).toBe('discord.gg');
		expect(findBlockedLink('https://www.discord.com/invite/x', [])).toBe(
			'www.discord.com',
		);
		expect(findBlockedLink('https://discord.gg/x', ['discord.gg'])).toBeNull();
		expect(hasInvite('HTTPS://DISCORD.GG/X')).toBe(true);
	});
});

describe('findBlockedLink', () => {
	it('allows subdomains of allowed domains only', () => {
		expect(
			findBlockedLink('https://cdn.youtube.com/x', ['youtube.com']),
		).toBeNull();
		expect(
			findBlockedLink('https://youtube.com.evil.io', ['youtube.com']),
		).toBe('youtube.com.evil.io');
		expect(findBlockedLink('https://notyoutube.com', ['youtube.com'])).toBe(
			'notyoutube.com',
		);
		expect(findBlockedLink('https://user@Evil.com:8080/p', [])).toBe(
			'evil.com',
		);
	});
	it('blocks invites with the links filter', () => {
		expect(findBlockedLink('https://discord.gg/abc', [])).toBe('discord.gg');
	});
	it('always allows the built-in domains', () => {
		expect(findBlockedLink('https://tenor.com/view/x', [])).toBeNull();
		expect(findBlockedLink('https://cdn.discordapp.com/a.png', [])).toBeNull();
		expect(
			findBlockedLink('https://discord.com/channels/1/2/3', []),
		).toBeNull();
	});
});

describe('normalizeDomain', () => {
	it('normalizes and validates', () => {
		expect(normalizeDomain('https://www.YouTube.com/watch?v=1')).toBe(
			'youtube.com',
		);
		expect(normalizeDomain('example.com:8080/x')).toBe('example.com');
		expect(normalizeDomain('localhost')).toBeNull();
	});
});

describe('findBannedWord matching', () => {
	it('ignores zero-width characters and matches spaces flexibly', () => {
		expect(findBannedWord('ba\u200Bd', ['bad'])).toBe('bad');
		expect(findBannedWord('very  bad\nword', ['bad word'])).toBe('bad word');
		expect(findBannedWord('fine', ['bad'])).toBeNull();
		expect(findBannedWord('x', [])).toBeNull();
	});
});

describe('parseWordList', () => {
	it('splits, trims and drops empties', () => {
		expect(parseWordList(' a, b ,,c ')).toEqual(['a', 'b', 'c']);
	});
	it('rejects words containing a pipe', () => {
		expect(() => parseWordList('a, b|c')).toThrow('cannot contain "|"');
	});
	it('rejects words over 50 characters', () => {
		expect(() => parseWordList('x'.repeat(51))).toThrow(UserError);
	});
});

describe('isCaps', () => {
	it('uses the letter ratio and length thresholds', () => {
		expect(isCaps('HELLO THERE WORLD')).toBe(true);
		expect(isCaps('Hello There World')).toBe(false);
		expect(isCaps('ABCDEFGHIJ')).toBe(false);
		expect(isCaps('ABCDEFGHIJK')).toBe(true);
		expect(isCaps('1234567890123 ABCDEFGHIJ')).toBe(false);
		expect(isCaps('lol <:KEKW:1> <:KEKW:1> <:KEKW:1>')).toBe(false);
		expect(isCaps('<@123> <#456> <a:PARTY:7> ABCDEFGHIJK')).toBe(true);
	});
});

describe('activity tracker', () => {
	it('flags the 6th message within 5 seconds', () => {
		const t = createActivityTracker();
		for (let i = 0; i < 5; i++) {
			expect(t.record('k', `m${i}`, i * 1000).spam).toBe(false);
		}
		expect(t.record('k', 'm5', 4900).spam).toBe(true);
	});
	it('slides the window', () => {
		const t = createActivityTracker();
		for (let i = 0; i < 5; i++) t.record('k', `m${i}`, i * 1000);
		expect(t.record('k', 'm5', 5100).spam).toBe(false);
	});
	it('flags the 3rd identical message within 60 seconds', () => {
		const t = createActivityTracker();
		expect(t.record('k', 'hello', 0).repeat).toBe(false);
		expect(t.record('k', 'HELLO ', 1000).repeat).toBe(false);
		expect(t.record('k', 'hello', 2000).repeat).toBe(true);
	});
	it('ignores very short texts for repeat but not for spam', () => {
		const t = createActivityTracker();
		for (let i = 0; i < 3; i++) {
			expect(t.record('k', 'gg', i).repeat).toBe(false);
		}
		expect(t.record('k', 'gg', 4).spam).toBe(false);
		expect(t.record('k', 'gg', 5).spam).toBe(false);
		expect(t.record('k', 'gg', 6).spam).toBe(true);
	});
	it('forgets repeats after 60 seconds', () => {
		const t = createActivityTracker();
		t.record('k', 'hello', 0);
		t.record('k', 'hello', 1000);
		expect(t.record('k', 'hello', 61_001).repeat).toBe(false);
	});
	it('drops idle keys of other members', () => {
		const t = createActivityTracker();
		t.record('a', 'x', 0);
		t.record('b', 'x', 30_000);
		expect(t.size()).toBe(2);
		t.record('b', 'y', 61_000);
		expect(t.size()).toBe(1);
	});
	it('never repeats on empty text and isolates keys', () => {
		const t = createActivityTracker();
		for (let i = 0; i < 4; i++)
			expect(t.record('k', '  ', i).repeat).toBe(false);
		t.record('a', 'x', 0);
		t.record('a', 'x', 1);
		expect(t.record('b', 'x', 2).repeat).toBe(false);
	});
});

describe('detect', () => {
	const quiet = { spam: false, repeat: false };
	it('ignores disabled filters', () => {
		const s = settings([], { words: ['bad'] });
		expect(detect(s, { content: 'bad', mentionCount: 0 }, quiet)).toBeNull();
	});
	it('follows FILTERS order', () => {
		const s = settings(['words', 'caps'], { words: ['bad'] });
		expect(
			detect(s, { content: 'BAD BAD BAD BAD BAD', mentionCount: 0 }, quiet),
		).toBe('words');
	});
	it('ignores activity when null', () => {
		const s = settings(['spam', 'repeat']);
		const f = { content: 'x', mentionCount: 0 };
		expect(detect(s, f, { spam: true, repeat: true })).toBe('spam');
		expect(detect(s, f, { spam: false, repeat: true })).toBe('repeat');
		expect(detect(s, f, null)).toBeNull();
	});
	it('puts mentions before spam', () => {
		const s = settings(['spam', 'mentions']);
		const f = { content: 'x', mentionCount: 9 };
		expect(detect(s, f, { spam: true, repeat: false })).toBe('mentions');
	});
	it('triggers mentions above 5', () => {
		const s = settings(['mentions']);
		expect(detect(s, { content: 'x', mentionCount: 5 }, quiet)).toBeNull();
		expect(detect(s, { content: 'x', mentionCount: 6 }, quiet)).toBe(
			'mentions',
		);
	});
});

describe('sanction gate', () => {
	it('allows once per window per key', () => {
		const g = createSanctionGate();
		expect(g.tryConsume('k', 0)).toBe(true);
		expect(g.tryConsume('k', 9000)).toBe(false);
		expect(g.tryConsume('k', 10_000)).toBe(true);
		expect(g.tryConsume('other', 9000)).toBe(true);
	});
});

describe('texts', () => {
	it('builds DM texts', () => {
		expect(automodDmText('Srv', 'caps', 'warn', 0)).toBe(
			'Your message in **Srv** was removed by AutoMod (Caps). You received a warning.',
		);
		expect(automodDmText('Srv', 'links', 'timeout', 3600)).toBe(
			'Your message in **Srv** was removed by AutoMod (Links). You have been timed out for 1h.',
		);
	});
	it('builds the log embed', () => {
		const e = automodLogEmbed({
			userId: '1',
			deleted: true,
			channelId: '2',
			filter: 'words',
			action: 'timeout',
			timeoutSeconds: 600,
			content: '',
			caseNumber: 4,
			problems: ['No permission'],
		}).toJSON();
		expect(e.title).toBe('AutoMod — Banned words');
		const f = Object.fromEntries(
			(e.fields ?? []).map((x) => [x.name, x.value]),
		);
		expect(f.Member).toBe('<@1> (1)');
		expect(f.Channel).toBe('<#2>');
		expect(f.Action).toBe('Deleted + timeout 10m (case #4)');
		expect(f.Message).toBe('*(empty)*');
		expect(f.Problems).toBe('No permission');
	});
	it('says Not deleted when the delete failed', () => {
		const e = automodLogEmbed({
			userId: '1',
			deleted: false,
			channelId: '2',
			filter: 'words',
			action: 'warn',
			content: 'x',
			caseNumber: 2,
			problems: [],
		}).toJSON();
		expect(e.fields?.find((x) => x.name === 'Action')?.value).toBe(
			'Not deleted + warning (case #2)',
		);
	});
});
