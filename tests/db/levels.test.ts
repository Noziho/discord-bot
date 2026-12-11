import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../src/db/index.js';
import {
	addXp,
	addXpMany,
	getXp,
	rankedCount,
	rankOf,
	resetGuild,
	resetMember,
	setXp,
	topPage,
} from '../../src/db/levels.js';

let db: Db;

beforeEach(() => {
	db = createDb(':memory:');
});

describe('member xp', () => {
	it('creates the row, accumulates and never goes below 0', () => {
		expect(getXp(db, 'g', 'u')).toBe(0);
		expect(addXp(db, 'g', 'u', 20)).toEqual({ before: 0, after: 20 });
		expect(addXp(db, 'g', 'u', 5)).toEqual({ before: 20, after: 25 });
		expect(addXp(db, 'g', 'u', -50)).toEqual({ before: 25, after: 0 });
		expect(getXp(db, 'g', 'u')).toBe(0);
	});

	it('clamps a removal on a 20 xp member', () => {
		setXp(db, 'g', 'u', 20);
		expect(addXp(db, 'g', 'u', -50)).toEqual({ before: 20, after: 0 });
	});

	it('addXpMany returns before/after for each member', () => {
		addXp(db, 'g', 'a', 10);
		const res = addXpMany(db, 'g', [
			{ userId: 'a', amount: 5 },
			{ userId: 'b', amount: 7 },
		]);
		expect(res).toEqual([
			{ userId: 'a', before: 10, after: 15 },
			{ userId: 'b', before: 0, after: 7 },
		]);
	});

	it('ranks with ties sharing a rank, ignoring other servers', () => {
		setXp(db, 'g', 'a', 300);
		setXp(db, 'g', 'b', 300);
		setXp(db, 'g', 'c', 100);
		setXp(db, 'other', 'd', 9999);
		expect(rankOf(db, 'g', 'a')).toBe(1);
		expect(rankOf(db, 'g', 'b')).toBe(1);
		expect(rankOf(db, 'g', 'c')).toBe(3);
		expect(rankOf(db, 'g', 'nobody')).toBeNull();
	});

	it('paginates the leaderboard', () => {
		for (let i = 1; i <= 12; i++) {
			setXp(db, 'g', `u${String(i).padStart(2, '0')}`, i * 10);
		}
		setXp(db, 'g', 'zero', 0);
		const p0 = topPage(db, 'g', 0);
		const p1 = topPage(db, 'g', 1);
		expect(p0).toHaveLength(10);
		expect(p0[0]).toEqual({ userId: 'u12', xp: 120 });
		expect(p1).toEqual([
			{ userId: 'u02', xp: 20 },
			{ userId: 'u01', xp: 10 },
		]);
		expect(rankedCount(db, 'g')).toBe(12);
	});

	it('resets a member and a guild', () => {
		setXp(db, 'g', 'a', 10);
		setXp(db, 'g', 'b', 10);
		setXp(db, 'other', 'a', 10);
		resetMember(db, 'g', 'a');
		expect(getXp(db, 'g', 'a')).toBe(0);
		expect(resetGuild(db, 'g')).toBe(1);
		expect(getXp(db, 'other', 'a')).toBe(10);
	});
});
