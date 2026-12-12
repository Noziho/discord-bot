import { describe, expect, it } from 'vitest';
import {
	botBlockText,
	createNukeTracker,
	createRaidTracker,
	isExempt,
	isTooYoung,
	nukeAlertText,
	raidAlertText,
	youngAccountText,
} from '../../../src/modules/protection/rules.js';
import type { ProtectionSettings } from '../../../src/modules/protection/store.js';

describe('raid tracker', () => {
	it('starts on the 11th join in 10 seconds, then reports raid', () => {
		const t = createRaidTracker();
		for (let i = 0; i < 10; i++)
			expect(t.join('g', `u${i}`, i * 900).action).toBe('none');
		const r = t.join('g', 'u10', 9_000);
		expect(r.action).toBe('start');
		if (r.action === 'start')
			expect(r.userIds).toEqual([
				'u0',
				'u1',
				'u2',
				'u3',
				'u4',
				'u5',
				'u6',
				'u7',
				'u8',
				'u9',
				'u10',
			]);
		expect(t.join('g', 'u11', 9_100).action).toBe('raid');
		expect(t.isActive('g', 9_000 + 599_000)).toBe(true);
		expect(t.isActive('g', 9_000 + 601_000)).toBe(false);
	});

	it('restarts from zero after the raid mode expires', () => {
		const t = createRaidTracker();
		for (let i = 0; i < 11; i++) t.join('g', `u${i}`, 0);
		expect(t.join('g', 'x', 601_000).action).toBe('none');
	});

	it('does not trigger on joins spread over 12 seconds', () => {
		const t = createRaidTracker();
		for (let i = 0; i < 11; i++)
			expect(t.join('g', `u${i}`, i * 1_200).action).toBe('none');
	});

	it('keeps guilds independent', () => {
		const t = createRaidTracker();
		for (let i = 0; i < 11; i++) t.join('a', `u${i}`, 0);
		expect(t.isActive('a', 1)).toBe(true);
		expect(t.isActive('b', 1)).toBe(false);
		expect(t.join('b', 'u', 1).action).toBe('none');
	});
});

describe('nuke tracker', () => {
	it('flags the 4th channel delete then resets', () => {
		const t = createNukeTracker();
		for (let i = 0; i < 3; i++)
			expect(t.record('g', 'e', 'channelDelete', i)).toBe(false);
		expect(t.record('g', 'e', 'channelDelete', 3)).toBe(true);
		expect(t.record('g', 'e', 'channelDelete', 4)).toBe(false);
	});

	it('ignores actions older than 60 seconds', () => {
		const t = createNukeTracker();
		for (const at of [0, 20_000, 40_000, 61_000])
			expect(t.record('g', 'e', 'channelDelete', at)).toBe(false);
	});

	it('allows 5 bans and flags the 6th', () => {
		const t = createNukeTracker();
		for (let i = 0; i < 5; i++)
			expect(t.record('g', 'e', 'ban', i)).toBe(false);
		expect(t.record('g', 'e', 'ban', 5)).toBe(true);
	});

	it('keeps kinds and executors independent', () => {
		const t = createNukeTracker();
		for (let i = 0; i < 3; i++) t.record('g', 'e', 'channelDelete', i);
		expect(t.record('g', 'e', 'roleDelete', 3)).toBe(false);
		expect(t.record('g', 'other', 'channelDelete', 4)).toBe(false);
	});

	it('counts the same executor separately per guild', () => {
		const t = createNukeTracker();
		for (let i = 0; i < 3; i++) t.record('g1', 'e', 'channelDelete', i);
		expect(t.record('g2', 'e', 'channelDelete', 3)).toBe(false);
		expect(t.record('g1', 'e', 'channelDelete', 4)).toBe(true);
	});
});

describe('isTooYoung', () => {
	const now = new Date('2026-01-10T00:00:00Z');
	it('is disabled at 0 days', () => {
		expect(isTooYoung(new Date('2026-01-09T00:00:00Z'), 0, now)).toBe(false);
	});
	it('compares the age to the minimum', () => {
		expect(isTooYoung(new Date('2026-01-08T00:00:00Z'), 7, now)).toBe(true);
		expect(isTooYoung(new Date('2026-01-02T00:00:00Z'), 7, now)).toBe(false);
	});
});

describe('isExempt', () => {
	const s = { trustedIds: ['t'] } as ProtectionSettings;
	it('exempts owner, bot and trusted members only', () => {
		expect(isExempt(s, 'o', 'b', 'o')).toBe(true);
		expect(isExempt(s, 'o', 'b', 'b')).toBe(true);
		expect(isExempt(s, 'o', 'b', 't')).toBe(true);
		expect(isExempt(s, 'o', 'b', 'x')).toBe(false);
	});
});

describe('texts', () => {
	it('raid alert', () => {
		expect(raidAlertText(['1', '2'], 'timeout', 11)).toBe(
			'<@&1> <@&2> Raid detected: 11 members joined in 10 seconds. Raid mode is on for 10 minutes: new members are timed out for 1 hour.',
		);
		expect(raidAlertText([], 'kick', 12)).toBe(
			'Raid detected: 12 members joined in 10 seconds. Raid mode is on for 10 minutes: new members are kicked.',
		);
	});
	it('nuke alert', () => {
		expect(nukeAlertText('9', 'ban', 'stripped', ['a', 'b'])).toBe(
			'Anti-nuke: <@9> banned members too fast. Their roles were removed.\na\nb',
		);
		expect(nukeAlertText('9', 'roleDelete', 'kicked', [])).toBe(
			'Anti-nuke: <@9> deleted roles too fast. The bot was kicked.',
		);
	});
	it('nuke alert when the action failed', () => {
		expect(nukeAlertText('9', 'ban', 'failed', ['Could not kick it.'])).toBe(
			'Anti-nuke: <@9> banned members too fast. I could not fully act:\nCould not kick it.',
		);
	});
	it('bot block and young account', () => {
		expect(botBlockText('1', '2', true)).toBe(
			'Bot blocked: <@1> was added by <@2>, who is not trusted. It was kicked.',
		);
		expect(botBlockText('1', '2', false)).toBe(
			'Bot blocked: <@1> was added by <@2>, who is not trusted. I could not kick it.',
		);
		expect(youngAccountText('1', 7, true)).toBe(
			'<@1> was kicked: account younger than 7 day(s).',
		);
		expect(youngAccountText('1', 7, false)).toBe(
			'<@1> was not kicked (missing permission): account younger than 7 day(s).',
		);
	});
});
