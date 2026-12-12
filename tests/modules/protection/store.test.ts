import { beforeEach, describe, expect, it } from 'vitest';
import { UserError } from '../../../src/core/errors.js';
import { createDb, type Db } from '../../../src/db/index.js';
import { protectionConfig } from '../../../src/db/schema.js';
import {
	addTrusted,
	getProtection,
	MAX_TRUSTED,
	removeTrusted,
	updateProtection,
} from '../../../src/modules/protection/store.js';

let db: Db;
beforeEach(() => {
	db = createDb(':memory:');
});

describe('protection store', () => {
	it('returns defaults on a fresh guild without writing', () => {
		expect(getProtection(db, 'g1')).toEqual({
			antiraidEnabled: false,
			raidAction: 'timeout',
			minAccountAgeDays: 0,
			antinukeEnabled: false,
			botblockEnabled: false,
			trustedIds: [],
		});
		expect(db.select().from(protectionConfig).all()).toHaveLength(0);
	});

	it('updates only the given fields', () => {
		updateProtection(db, 'g1', { antiraidEnabled: true, raidAction: 'kick' });
		const s = updateProtection(db, 'g1', { minAccountAgeDays: 7 });
		expect(s.antiraidEnabled).toBe(true);
		expect(s.raidAction).toBe('kick');
		expect(s.minAccountAgeDays).toBe(7);
		expect(s.antinukeEnabled).toBe(false);
	});

	it('returns current settings for an empty patch', () => {
		expect(updateProtection(db, 'g1', {}).trustedIds).toEqual([]);
		updateProtection(db, 'g1', { botblockEnabled: true });
		expect(updateProtection(db, 'g1', {}).botblockEnabled).toBe(true);
	});

	it('adds and removes trusted ids', () => {
		expect(addTrusted(db, 'g1', 'u1')).toBe(true);
		expect(addTrusted(db, 'g1', 'u1')).toBe(false);
		expect(removeTrusted(db, 'g1', 'u2')).toBe(false);
		expect(removeTrusted(db, 'g1', 'u1')).toBe(true);
		expect(getProtection(db, 'g1').trustedIds).toEqual([]);
	});

	it('refuses the 26th trusted member', () => {
		for (let i = 0; i < MAX_TRUSTED; i++) addTrusted(db, 'g1', `u${i}`);
		expect(() => addTrusted(db, 'g1', 'extra')).toThrow(UserError);
		expect(getProtection(db, 'g1').trustedIds).toHaveLength(MAX_TRUSTED);
	});

	it('keeps guilds isolated', () => {
		addTrusted(db, 'g1', 'u1');
		updateProtection(db, 'g1', { antinukeEnabled: true });
		expect(getProtection(db, 'g2').trustedIds).toEqual([]);
		expect(getProtection(db, 'g2').antinukeEnabled).toBe(false);
	});

	it('treats corrupted JSON as an empty list', () => {
		db.insert(protectionConfig)
			.values({ guildId: 'g1', trustedIds: '{nope' })
			.run();
		expect(getProtection(db, 'g1').trustedIds).toEqual([]);
	});
});
