import { beforeEach, describe, expect, it } from 'vitest';
import { UserError } from '../../src/core/errors.js';
import { createDb, type Db } from '../../src/db/index.js';
import {
	addExclusion,
	addReward,
	addXp,
	addXpMany,
	DEFAULT_LEVEL_MESSAGE,
	forgetChannel,
	forgetRole,
	getLevelConfig,
	getXp,
	listMultipliers,
	listRewards,
	rankedCount,
	rankOf,
	removeExclusion,
	removeMultiplier,
	removeReward,
	resetGuild,
	resetMember,
	setMultiplier,
	setXp,
	topPage,
	updateLevelConfig,
} from '../../src/db/levels.js';

let db: Db;

beforeEach(() => {
	db = createDb(':memory:');
});

describe('top ranks', () => {
	it('gives tied members the same rank across pages', () => {
		setXp(db, 'g', 'a', 100);
		setXp(db, 'g', 'b', 50);
		setXp(db, 'g', 'c', 50);
		setXp(db, 'g', 'd', 10);
		const p0 = topPage(db, 'g', 0, 2);
		const p1 = topPage(db, 'g', 1, 2);
		expect(p0.map((r) => r.rank)).toEqual([1, 2]);
		expect(p1.map((r) => [r.userId, r.rank])).toEqual([
			['c', 2],
			['d', 4],
		]);
		expect(rankOf(db, 'g', 'c')).toBe(2);
		expect(rankOf(db, 'g', 'd')).toBe(4);
	});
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
		expect(p0[0]).toEqual({ userId: 'u12', xp: 120, rank: 1 });
		expect(p1).toEqual([
			{ userId: 'u02', xp: 20, rank: 11 },
			{ userId: 'u01', xp: 10, rank: 12 },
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

describe('level config', () => {
	it('returns defaults for an unknown guild', () => {
		expect(getLevelConfig(db, 'g')).toEqual({
			guildId: 'g',
			announceMode: 'same',
			announceChannelId: null,
			announceMessage: DEFAULT_LEVEL_MESSAGE,
			rewardMode: 'stack',
			excludedChannelIds: [],
			excludedRoleIds: [],
		});
	});

	it('updates fields and resets the message with null', () => {
		updateLevelConfig(db, 'g', {
			announceMode: 'channel',
			announceChannelId: 'c1',
			announceMessage: 'hi {user}',
			rewardMode: 'replace',
		});
		expect(getLevelConfig(db, 'g')).toMatchObject({
			announceMode: 'channel',
			announceChannelId: 'c1',
			announceMessage: 'hi {user}',
			rewardMode: 'replace',
		});
		updateLevelConfig(db, 'g', { announceMessage: null });
		const cfg = getLevelConfig(db, 'g');
		expect(cfg.announceMessage).toBe(DEFAULT_LEVEL_MESSAGE);
		expect(cfg.announceMode).toBe('channel');
		expect(getLevelConfig(db, 'other').announceMode).toBe('same');
	});

	it('manages exclusions with duplicates and a limit of 25', () => {
		expect(addExclusion(db, 'g', 'channel', 'c1')).toBe(true);
		expect(addExclusion(db, 'g', 'channel', 'c1')).toBe(false);
		expect(addExclusion(db, 'g', 'role', 'r1')).toBe(true);
		expect(getLevelConfig(db, 'g').excludedChannelIds).toEqual(['c1']);
		expect(getLevelConfig(db, 'g').excludedRoleIds).toEqual(['r1']);
		for (let i = 2; i <= 25; i++) addExclusion(db, 'g', 'channel', `c${i}`);
		expect(() => addExclusion(db, 'g', 'channel', 'c26')).toThrow(
			new UserError('You can exclude at most 25 channels.'),
		);
		for (let i = 2; i <= 25; i++) addExclusion(db, 'g', 'role', `r${i}`);
		expect(() => addExclusion(db, 'g', 'role', 'r26')).toThrow(
			new UserError('You can exclude at most 25 roles.'),
		);
		expect(removeExclusion(db, 'g', 'channel', 'c1')).toBe(true);
		expect(removeExclusion(db, 'g', 'channel', 'c1')).toBe(false);
		expect(getLevelConfig(db, 'g').excludedChannelIds).toHaveLength(24);
	});
});

describe('level rewards', () => {
	it('sorts by level then id, rejects duplicates and removes', () => {
		addReward(db, 'g', 10, 'rb');
		addReward(db, 'g', 5, 'ra');
		addReward(db, 'g', 10, 'rc');
		addReward(db, 'other', 1, 'rx');
		expect(listRewards(db, 'g').map((r) => r.roleId)).toEqual([
			'ra',
			'rb',
			'rc',
		]);
		expect(() => addReward(db, 'g', 20, 'ra')).toThrow(
			new UserError('That role is already a reward.'),
		);
		expect(removeReward(db, 'g', 'rb')).toBe(true);
		expect(removeReward(db, 'g', 'rb')).toBe(false);
		expect(listRewards(db, 'g')).toHaveLength(2);
	});

	it('limits to 25 rewards', () => {
		for (let i = 1; i <= 25; i++) addReward(db, 'g', i, `r${i}`);
		expect(() => addReward(db, 'g', 30, 'r26')).toThrow(
			new UserError('You can have at most 25 rewards.'),
		);
	});
});

describe('level multipliers', () => {
	it('inserts, replaces the value, limits and removes', () => {
		setMultiplier(db, 'g', 'r1', 2);
		setMultiplier(db, 'g', 'r1', 1.5);
		expect(listMultipliers(db, 'g')).toEqual([{ roleId: 'r1', value: 1.5 }]);
		for (let i = 2; i <= 25; i++) setMultiplier(db, 'g', `r${i}`, 2);
		expect(() => setMultiplier(db, 'g', 'r26', 2)).toThrow(
			new UserError('You can have at most 25 multipliers.'),
		);
		setMultiplier(db, 'g', 'r2', 3);
		expect(removeMultiplier(db, 'g', 'r1')).toBe(true);
		expect(removeMultiplier(db, 'g', 'r1')).toBe(false);
	});
});

describe('forgetRole / forgetChannel', () => {
	it('clean one server only', () => {
		for (const g of ['g', 'other']) {
			addReward(db, g, 5, 'r1');
			setMultiplier(db, g, 'r1', 2);
			addExclusion(db, g, 'role', 'r1');
			addExclusion(db, g, 'channel', 'c1');
			updateLevelConfig(db, g, {
				announceMode: 'channel',
				announceChannelId: 'c1',
			});
		}
		forgetRole(db, 'g', 'r1');
		forgetChannel(db, 'g', 'c1');
		expect(listRewards(db, 'g')).toEqual([]);
		expect(listMultipliers(db, 'g')).toEqual([]);
		expect(getLevelConfig(db, 'g')).toMatchObject({
			excludedRoleIds: [],
			excludedChannelIds: [],
			announceChannelId: null,
		});
		expect(listRewards(db, 'other')).toHaveLength(1);
		expect(listMultipliers(db, 'other')).toHaveLength(1);
		expect(getLevelConfig(db, 'other')).toMatchObject({
			excludedRoleIds: ['r1'],
			excludedChannelIds: ['c1'],
			announceChannelId: 'c1',
		});
	});
});
