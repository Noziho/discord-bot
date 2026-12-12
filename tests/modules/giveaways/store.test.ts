import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../../src/db/index.js';
import {
	addWinners,
	attachGiveaway,
	cancelByChannel,
	cancelByMessage,
	cancelGiveaway,
	createGiveaway,
	deleteGiveaway,
	entryCount,
	finishGiveaway,
	getGiveaway,
	listEntries,
	listOpen,
	setTaskId,
	toggleEntry,
} from '../../../src/modules/giveaways/store.js';

let db: Db;
beforeEach(() => {
	db = createDb(':memory:');
});

function make(guildId = 'g1', channelId = 'c1', endsAt = new Date(5_000)) {
	return createGiveaway(db, {
		guildId,
		channelId,
		hostId: 'host',
		prize: 'Nitro',
		winnerCount: 1,
		endsAt,
		requiredRoleId: null,
		requiredLevel: null,
	});
}

describe('createGiveaway', () => {
	it('returns the full open row', () => {
		const g = make();
		expect(g).toMatchObject({
			guildId: 'g1',
			channelId: 'c1',
			messageId: null,
			hostId: 'host',
			prize: 'Nitro',
			winnerCount: 1,
			status: 'open',
			taskId: null,
			winnerIds: [],
			requiredRoleId: null,
			requiredLevel: null,
		});
		expect(g.endsAt).toEqual(new Date(5_000));
		expect(typeof g.id).toBe('number');
	});

	it('rejects the 26th open giveaway on a guild', () => {
		for (let i = 0; i < 25; i++) make();
		expect(() => make()).toThrow('You can have at most 25 running giveaways.');
	});

	it('does not count ended giveaways or other guilds', () => {
		const first = make();
		finishGiveaway(db, first.id, []);
		for (let i = 0; i < 24; i++) make();
		for (let i = 0; i < 25; i++) make('g2');
		expect(() => make()).not.toThrow();
		expect(() => make()).toThrow('at most 25');
	});
});

describe('attach / get / list / delete', () => {
	it('attaches message and task', () => {
		const g = make();
		attachGiveaway(db, g.id, 'm1', 7);
		expect(getGiveaway(db, 'g1', g.id)).toMatchObject({
			messageId: 'm1',
			taskId: 7,
		});
	});

	it('getGiveaway of another guild is null', () => {
		const g = make();
		expect(getGiveaway(db, 'g2', g.id)).toBeNull();
	});

	it('listOpen returns only open, sorted by endsAt', () => {
		const late = make('g1', 'c1', new Date(9_000));
		const early = make('g1', 'c1', new Date(1_000));
		const done = make('g1', 'c1', new Date(2_000));
		finishGiveaway(db, done.id, []);
		make('g2');
		expect(listOpen(db, 'g1').map((g) => g.id)).toEqual([early.id, late.id]);
	});

	it('deleteGiveaway removes its entries too', () => {
		const g = make();
		toggleEntry(db, g.id, 'u1');
		deleteGiveaway(db, g.id);
		expect(getGiveaway(db, 'g1', g.id)).toBeNull();
		expect(listEntries(db, g.id)).toEqual([]);
	});
});

describe('entries', () => {
	it('toggles in and out', () => {
		const g = make();
		expect(toggleEntry(db, g.id, 'u1')).toEqual({ joined: true, count: 1 });
		expect(toggleEntry(db, g.id, 'u1')).toEqual({ joined: false, count: 0 });
	});

	it('counts several members without duplicates', () => {
		const g = make();
		toggleEntry(db, g.id, 'u1');
		expect(toggleEntry(db, g.id, 'u2')).toEqual({ joined: true, count: 2 });
		expect(entryCount(db, g.id)).toBe(2);
		expect(listEntries(db, g.id).sort()).toEqual(['u1', 'u2']);
	});
});

describe('toggleEntry on a closed giveaway', () => {
	it('refuses ended and cancelled giveaways without touching entries', () => {
		const ended = make();
		toggleEntry(db, ended.id, 'u1');
		finishGiveaway(db, ended.id, []);
		expect(toggleEntry(db, ended.id, 'u2')).toBeNull();
		expect(toggleEntry(db, ended.id, 'u1')).toBeNull();
		expect(listEntries(db, ended.id)).toEqual(['u1']);
		const cancelled = make();
		cancelGiveaway(db, cancelled.id);
		expect(toggleEntry(db, cancelled.id, 'u1')).toBeNull();
		expect(toggleEntry(db, 9999, 'u1')).toBeNull();
	});
});

describe('finish / cancel', () => {
	it('finishes once and keeps the first winners', () => {
		const g = make();
		expect(finishGiveaway(db, g.id, ['a'])).toBe(true);
		expect(finishGiveaway(db, g.id, ['b'])).toBe(false);
		expect(getGiveaway(db, 'g1', g.id)).toMatchObject({
			status: 'ended',
			winnerIds: ['a'],
		});
	});

	it('cancel of an ended giveaway is null; finish of a cancelled is false', () => {
		const ended = make();
		finishGiveaway(db, ended.id, []);
		expect(cancelGiveaway(db, ended.id)).toBeNull();
		const open = make();
		expect(cancelGiveaway(db, open.id)).toMatchObject({ id: open.id });
		expect(finishGiveaway(db, open.id, ['a'])).toBe(false);
		expect(cancelGiveaway(db, open.id)).toBeNull();
	});

	it('addWinners appends without duplicates', () => {
		const g = make();
		expect(addWinners(db, g.id, ['a'])).toEqual(['a']);
		expect(addWinners(db, g.id, ['a', 'b'])).toEqual(['a', 'b']);
	});

	it('cancelByMessage returns the row then null', () => {
		const g = make();
		attachGiveaway(db, g.id, 'm1', 1);
		expect(cancelByMessage(db, 'm1')).toMatchObject({ id: g.id });
		expect(cancelByMessage(db, 'm1')).toBeNull();
	});

	it('cancelByChannel cancels only open giveaways of that channel', () => {
		const a = make('g1', 'c1');
		const b = make('g1', 'c1');
		const other = make('g1', 'c2');
		finishGiveaway(db, b.id, []);
		expect(cancelByChannel(db, 'c1').map((g) => g.id)).toEqual([a.id]);
		expect(getGiveaway(db, 'g1', other.id)?.status).toBe('open');
		expect(getGiveaway(db, 'g1', b.id)?.status).toBe('ended');
	});
});

describe('finishGiveaway end time', () => {
	it('moves endsAt back to now when finishing early', () => {
		const g = make('g1', 'c1', new Date(9_000));
		expect(finishGiveaway(db, g.id, [], new Date(2_000))).toBe(true);
		expect(getGiveaway(db, 'g1', g.id)?.endsAt).toEqual(new Date(2_000));
	});

	it('keeps endsAt when finishing after it', () => {
		const g = make('g1', 'c1', new Date(1_000));
		finishGiveaway(db, g.id, [], new Date(2_000));
		expect(getGiveaway(db, 'g1', g.id)?.endsAt).toEqual(new Date(1_000));
	});
});

describe('setTaskId', () => {
	it('replaces the task id', () => {
		const g = make();
		attachGiveaway(db, g.id, 'm1', 7);
		setTaskId(db, g.id, 11);
		expect(getGiveaway(db, 'g1', g.id)?.taskId).toBe(11);
	});
});
