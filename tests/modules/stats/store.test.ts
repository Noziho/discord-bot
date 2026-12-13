import { describe, expect, it } from 'vitest';
import { createDb } from '../../../src/db/index.js';
import { statsDaily, statsMemberDaily } from '../../../src/db/schema.js';
import {
	addVoiceMinutes,
	bumpGuild,
	bumpMember,
	guildDays,
	memberTotals,
	pruneBefore,
} from '../../../src/modules/stats/store.js';

describe('stats store', () => {
	it('accumulates bumps', () => {
		const db = createDb(':memory:');
		bumpGuild(db, 'g', '2026-01-01', 'messages');
		bumpGuild(db, 'g', '2026-01-01', 'messages', 4);
		bumpGuild(db, 'g', '2026-01-01', 'joins');
		expect(guildDays(db, 'g', '2026-01-01')).toEqual([
			{
				guildId: 'g',
				day: '2026-01-01',
				joins: 1,
				leaves: 0,
				messages: 5,
				voiceMinutes: 0,
			},
		]);
	});

	it('addVoiceMinutes adds per member', () => {
		const db = createDb(':memory:');
		addVoiceMinutes(db, 'g', ['a', 'b', 'c'], '2026-01-01');
		expect(guildDays(db, 'g', '2026-01-01')[0]?.voiceMinutes).toBe(3);
		expect(memberTotals(db, 'g', 'a', '2026-01-01').voiceMinutes).toBe(1);
		expect(memberTotals(db, 'g', 'c', '2026-01-01').voiceMinutes).toBe(1);
	});

	it('memberTotals only covers the period and guild', () => {
		const db = createDb(':memory:');
		bumpMember(db, 'g', 'u', '2026-01-01', 'messages', 10);
		bumpMember(db, 'g', 'u', '2026-01-05', 'messages', 2);
		bumpMember(db, 'g', 'u', '2026-01-05', 'voiceMinutes', 7);
		bumpMember(db, 'other', 'u', '2026-01-05', 'messages', 100);
		expect(memberTotals(db, 'g', 'u', '2026-01-02')).toEqual({
			messages: 2,
			voiceMinutes: 7,
		});
		expect(memberTotals(db, 'g', 'nobody', '2026-01-01')).toEqual({
			messages: 0,
			voiceMinutes: 0,
		});
	});

	it('guildDays keeps guilds separate and sorted', () => {
		const db = createDb(':memory:');
		bumpGuild(db, 'g', '2026-01-02', 'joins');
		bumpGuild(db, 'g', '2026-01-01', 'joins');
		bumpGuild(db, 'o', '2026-01-01', 'joins', 9);
		expect(guildDays(db, 'g', '2026-01-01').map((r) => r.day)).toEqual([
			'2026-01-01',
			'2026-01-02',
		]);
	});

	it('pruneBefore keeps the cutoff day in both tables', () => {
		const db = createDb(':memory:');
		for (const d of ['2026-01-01', '2026-01-02']) {
			bumpGuild(db, 'g', d, 'joins');
			bumpMember(db, 'g', 'u', d, 'messages');
		}
		pruneBefore(db, '2026-01-02');
		expect(
			db
				.select()
				.from(statsDaily)
				.all()
				.map((r) => r.day),
		).toEqual(['2026-01-02']);
		expect(
			db
				.select()
				.from(statsMemberDaily)
				.all()
				.map((r) => r.day),
		).toEqual(['2026-01-02']);
	});
});
