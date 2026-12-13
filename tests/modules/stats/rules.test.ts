import { describe, expect, it } from 'vitest';
import {
	countVoiceMinutes,
	cutoffDay,
	dayKey,
	fillDays,
	lastDays,
} from '../../../src/modules/stats/rules.js';

const t = (s: string) => Date.parse(s);

describe('dayKey', () => {
	it('switches at UTC midnight', () => {
		expect(dayKey(t('2026-03-01T00:00:00Z'))).toBe('2026-03-01');
		expect(dayKey(t('2026-03-01T00:00:00Z') - 1000)).toBe('2026-02-28');
	});
});

describe('lastDays', () => {
	it('returns consecutive keys ending today', () => {
		expect(lastDays(3, t('2026-12-13T10:00:00Z'))).toEqual([
			'2026-12-11',
			'2026-12-12',
			'2026-12-13',
		]);
		expect(lastDays(7, t('2026-12-13T10:00:00Z'))).toHaveLength(7);
	});
	it('crosses months and leap years', () => {
		expect(lastDays(3, t('2024-03-01T00:00:00Z'))).toEqual([
			'2024-02-28',
			'2024-02-29',
			'2024-03-01',
		]);
		expect(lastDays(2, t('2026-01-01T12:00:00Z'))).toEqual([
			'2025-12-31',
			'2026-01-01',
		]);
	});
});

describe('fillDays', () => {
	it('fills gaps, ignores out-of-period rows, keeps order', () => {
		const rows = [
			{ day: '2026-01-03', n: 3 },
			{ day: '2025-12-01', n: 9 },
			{ day: '2026-01-01', n: 1 },
		];
		expect(
			fillDays(rows, ['2026-01-01', '2026-01-02', '2026-01-03'], { n: 0 }),
		).toEqual([
			{ day: '2026-01-01', n: 1 },
			{ day: '2026-01-02', n: 0 },
			{ day: '2026-01-03', n: 3 },
		]);
	});
});

describe('cutoffDay', () => {
	it('is 365 days before', () => {
		expect(cutoffDay(t('2026-12-13T00:00:00Z'))).toBe('2025-12-13');
	});
});

describe('countVoiceMinutes', () => {
	const s = (userId: string, channelId: string | null, bot = false) => ({
		userId,
		channelId,
		bot,
	});
	it('skips bots, AFK channel and members without a channel', () => {
		expect(
			countVoiceMinutes(
				[s('a', 'v1'), s('b', 'v1', true), s('c', 'afk'), s('d', null)],
				'afk',
			),
		).toEqual(['a']);
	});
	it('a null AFK channel only drops entries without a channel', () => {
		expect(countVoiceMinutes([s('a', 'afk'), s('d', null)], null)).toEqual([
			'a',
		]);
	});
});
