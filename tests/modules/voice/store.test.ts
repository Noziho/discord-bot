import { describe, expect, it } from 'vitest';
import { UserError } from '../../../src/core/errors.js';
import { createDb } from '../../../src/db/index.js';
import {
	addCounter,
	addHub,
	addTemp,
	forgetChannel,
	getTemp,
	isHub,
	listCounters,
	listHubs,
	removeHub,
	setTempOwner,
	tempOwnedBy,
} from '../../../src/modules/voice/store.js';

describe('voice store', () => {
	it('caps hubs per guild', () => {
		const db = createDb(':memory:');
		for (let i = 0; i < 10; i++) addHub(db, 'g1', `h${i}`);
		expect(() => addHub(db, 'g1', 'h10')).toThrow(UserError);
		addHub(db, 'g2', 'other');
		expect(listHubs(db, 'g1')).toHaveLength(10);
	});

	it('tracks hubs', () => {
		const db = createDb(':memory:');
		addHub(db, 'g', 'h');
		expect(isHub(db, 'h')).toBe(true);
		expect(removeHub(db, 'g', 'h')).toBe(true);
		expect(isHub(db, 'h')).toBe(false);
	});

	it('finds and re-owns temp channels', () => {
		const db = createDb(':memory:');
		addTemp(db, { guildId: 'g', channelId: 't', ownerId: 'u1' });
		expect(tempOwnedBy(db, 'g', 'u1')?.channelId).toBe('t');
		expect(tempOwnedBy(db, 'g', 'u2')).toBeNull();
		setTempOwner(db, 't', 'u2');
		expect(getTemp(db, 't')?.ownerId).toBe('u2');
	});

	it('caps counters per guild', () => {
		const db = createDb(':memory:');
		for (let i = 0; i < 10; i++)
			addCounter(db, { guildId: 'g', channelId: `c${i}`, type: 'members' });
		expect(() =>
			addCounter(db, { guildId: 'g', channelId: 'c10', type: 'bots' }),
		).toThrow(UserError);
	});

	it('forgetChannel clears all tables', () => {
		const db = createDb(':memory:');
		addHub(db, 'g', 'a');
		addTemp(db, { guildId: 'g', channelId: 'b', ownerId: 'u' });
		addCounter(db, { guildId: 'g', channelId: 'c', type: 'voice' });
		for (const id of ['a', 'b', 'c']) forgetChannel(db, id);
		expect(isHub(db, 'a')).toBe(false);
		expect(getTemp(db, 'b')).toBeNull();
		expect(listCounters(db)).toHaveLength(0);
	});
});
