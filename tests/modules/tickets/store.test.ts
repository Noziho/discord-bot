import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../../src/db/index.js';
import {
	addCategory,
	addPanel,
	attachChannel,
	closeByChannel,
	deleteTicket,
	findCategory,
	forgetParent,
	forgetRole,
	getCategory,
	getTicketByChannel,
	getTicketConfig,
	listCategories,
	listClosing,
	listClosingBefore,
	listOpenWithChannel,
	listPanels,
	markClosing,
	removeCategory,
	removePanelByMessage,
	reserveTicket,
	setClaimed,
	setTranscriptChannel,
	updateCategory,
} from '../../../src/modules/tickets/store.js';

let db: Db;
beforeEach(() => {
	db = createDb(':memory:');
});

function cat(guildId: string, name: string, extra = {}) {
	return addCategory(db, {
		guildId,
		name,
		parentId: null,
		staffRoleIds: [],
		welcomeMessage: null,
		...extra,
	});
}

function reserve(guildId: string, ownerId: string, categoryId: number) {
	const r = reserveTicket(db, { guildId, ownerId, categoryId });
	if (!r.ok) throw new Error('expected ok');
	return r.ticket;
}

describe('reserveTicket details', () => {
	it('stores the owner tag and reason given at opening', () => {
		const c = cat('g', 'Support');
		const r = reserveTicket(db, {
			guildId: 'g',
			ownerId: 'u',
			categoryId: c.id,
			ownerTag: 'alice',
			reason: 'Lost my items',
		});
		if (!r.ok) throw new Error('expected ok');
		expect(r.ticket.ownerTag).toBe('alice');
		expect(r.ticket.reason).toBe('Lost my items');
	});
});

describe('config', () => {
	it('returns defaults then the stored channel', () => {
		expect(getTicketConfig(db, 'g')).toEqual({
			transcriptChannelId: null,
			counter: 0,
		});
		setTranscriptChannel(db, 'g', 'c1');
		expect(getTicketConfig(db, 'g').transcriptChannelId).toBe('c1');
		setTranscriptChannel(db, 'g', null);
		expect(getTicketConfig(db, 'g').transcriptChannelId).toBeNull();
	});
});

describe('reserveTicket', () => {
	it('blocks a second ticket in the same category', () => {
		const c = cat('g', 'Support');
		const first = reserve('g', 'u', c.id);
		const second = reserveTicket(db, {
			guildId: 'g',
			ownerId: 'u',
			categoryId: c.id,
		});
		expect(second.ok).toBe(false);
		if (!second.ok) expect(second.existing.id).toBe(first.id);
	});

	it('blocks a ticket in another category', () => {
		const a = cat('g', 'A');
		const b = cat('g', 'B');
		const first = reserve('g', 'u', a.id);
		const r = reserveTicket(db, {
			guildId: 'g',
			ownerId: 'u',
			categoryId: b.id,
		});
		expect(r.ok).toBe(false);
		if (!r.ok) expect(r.existing.id).toBe(first.id);
	});

	it('allows other members and other servers', () => {
		const c = cat('g', 'A');
		const d = cat('h', 'A');
		reserve('g', 'u', c.id);
		expect(
			reserveTicket(db, { guildId: 'g', ownerId: 'v', categoryId: c.id }).ok,
		).toBe(true);
		expect(
			reserveTicket(db, { guildId: 'h', ownerId: 'u', categoryId: d.id }).ok,
		).toBe(true);
	});

	it('numbers per server', () => {
		const c = cat('g', 'A');
		const d = cat('h', 'A');
		expect([
			reserve('g', 'a', c.id).number,
			reserve('g', 'b', c.id).number,
			reserve('g', 'c', c.id).number,
		]).toEqual([1, 2, 3]);
		expect(reserve('h', 'a', d.id).number).toBe(1);
		expect(getTicketConfig(db, 'g').counter).toBe(3);
	});

	it('frees the member once closed, but not while closing', () => {
		const c = cat('g', 'A');
		const t = reserve('g', 'u', c.id);
		attachChannel(db, t.id, 'chan');
		expect(markClosing(db, t.id, new Date())).toBe(true);
		expect(
			reserveTicket(db, { guildId: 'g', ownerId: 'u', categoryId: c.id }).ok,
		).toBe(false);
		expect(closeByChannel(db, 'chan')).toBe(true);
		const again = reserveTicket(db, {
			guildId: 'g',
			ownerId: 'u',
			categoryId: c.id,
		});
		expect(again.ok).toBe(true);
		if (again.ok) expect(again.ticket.number).toBe(2);
	});
});

describe('ticket lifecycle', () => {
	it('markClosing succeeds once', () => {
		const c = cat('g', 'A');
		const t = reserve('g', 'u', c.id);
		expect(markClosing(db, t.id, new Date())).toBe(true);
		expect(markClosing(db, t.id, new Date())).toBe(false);
	});

	it('listClosingBefore returns only older closing tickets', () => {
		const c = cat('g', 'A');
		const old = reserve('g', 'a', c.id);
		const recent = reserve('g', 'b', c.id);
		const open = reserve('g', 'c', c.id);
		markClosing(db, old.id, new Date(1_000_000));
		markClosing(db, recent.id, new Date(9_000_000));
		const res = listClosingBefore(db, new Date(5_000_000));
		expect(res.map((t) => t.id)).toEqual([old.id]);
		expect(res.map((t) => t.id)).not.toContain(open.id);
	});

	it('listClosing returns every closing ticket and no other', () => {
		const c = cat('g', 'A');
		const a = reserve('g', 'a', c.id);
		const b = reserve('g', 'b', c.id);
		reserve('g', 'c', c.id);
		markClosing(db, a.id, new Date(1_000_000));
		markClosing(db, b.id, new Date(9_000_000));
		expect(listClosing(db).map((t) => t.id)).toEqual([a.id, b.id]);
	});

	it('attachChannel, getTicketByChannel, closeByChannel', () => {
		const c = cat('g', 'A');
		const t = reserve('g', 'u', c.id);
		expect(attachChannel(db, t.id, 'chan')).toBe(true);
		expect(getTicketByChannel(db, 'chan')?.id).toBe(t.id);
		expect(getTicketByChannel(db, 'nope')).toBeNull();
		expect(closeByChannel(db, 'chan')).toBe(true);
		expect(getTicketByChannel(db, 'chan')?.status).toBe('closed');
		expect(closeByChannel(db, 'chan')).toBe(false);
	});

	it('frees the owner after closeByChannel (close then re-reserve)', () => {
		const c = cat('g', 'A');
		const t = reserve('g', 'u', c.id);
		attachChannel(db, t.id, 'chan');
		expect(
			reserveTicket(db, { guildId: 'g', ownerId: 'u', categoryId: c.id }).ok,
		).toBe(false);
		closeByChannel(db, 'chan');
		const again = reserveTicket(db, {
			guildId: 'g',
			ownerId: 'u',
			categoryId: c.id,
		});
		expect(again.ok).toBe(true);
	});

	it('listOpenWithChannel returns only open tickets with a channel', () => {
		const c = cat('g', 'A');
		const a = reserve('g', 'a', c.id);
		const b = reserve('g', 'b', c.id);
		const d = reserve('g', 'd', c.id);
		reserve('g', 'e', c.id); // no channel
		attachChannel(db, a.id, 'ca');
		attachChannel(db, b.id, 'cb');
		attachChannel(db, d.id, 'cd');
		markClosing(db, b.id, new Date());
		closeByChannel(db, 'cd');
		expect(listOpenWithChannel(db).map((t) => t.id)).toEqual([a.id]);
	});

	it('attachChannel returns false when the reservation is gone', () => {
		const c = cat('g', 'A');
		const t = reserve('g', 'u', c.id);
		deleteTicket(db, t.id);
		expect(attachChannel(db, t.id, 'chan')).toBe(false);
	});

	it('setClaimed works once', () => {
		const c = cat('g', 'A');
		const t = reserve('g', 'u', c.id);
		expect(setClaimed(db, t.id, 's1')).toBe(true);
		expect(setClaimed(db, t.id, 's2')).toBe(false);
	});
});

describe('categories', () => {
	it('rejects duplicate names ignoring case and spaces', () => {
		cat('g', 'Support');
		expect(() => cat('g', ' support ')).toThrow(
			'A category with that name already exists.',
		);
		expect(() => cat('h', 'Support')).not.toThrow();
	});

	it('rejects the 26th category', () => {
		for (let i = 0; i < 25; i++) cat('g', `Cat ${i}`);
		expect(() => cat('g', 'One more')).toThrow(
			'You can have at most 25 ticket categories.',
		);
	});

	it('finds, lists, gets, updates and removes', () => {
		const a = cat('g', 'Support', { staffRoleIds: ['r1'] });
		const b = cat('g', 'Billing');
		expect(findCategory(db, 'g', '  SUPPORT ')?.id).toBe(a.id);
		expect(findCategory(db, 'h', 'Support')).toBeNull();
		expect(listCategories(db, 'g').map((c) => c.id)).toEqual([a.id, b.id]);
		expect(getCategory(db, 'g', a.id)?.staffRoleIds).toEqual(['r1']);
		expect(getCategory(db, 'h', a.id)).toBeNull();
		const u = updateCategory(db, 'g', b.id, {
			name: 'Sales',
			welcomeMessage: 'hi',
		});
		expect(u.name).toBe('Sales');
		expect(u.welcomeMessage).toBe('hi');
		expect(() => updateCategory(db, 'g', b.id, { name: 'support' })).toThrow(
			'A category with that name already exists.',
		);
		expect(() =>
			updateCategory(db, 'g', b.id, { name: 'SALES' }),
		).not.toThrow();
		expect(removeCategory(db, 'g', a.id)).toBe(true);
		expect(removeCategory(db, 'g', a.id)).toBe(false);
	});

	it('removing a category keeps its open tickets', () => {
		const c = cat('g', 'A');
		const t = reserve('g', 'u', c.id);
		removeCategory(db, 'g', c.id);
		attachChannel(db, t.id, 'chan');
		expect(getTicketByChannel(db, 'chan')?.status).toBe('open');
	});

	it('forgetRole and forgetParent only touch the given server', () => {
		const a = cat('g', 'A', { staffRoleIds: ['r1', 'r2'], parentId: 'p' });
		const b = cat('h', 'A', { staffRoleIds: ['r1'], parentId: 'p' });
		forgetRole(db, 'g', 'r1');
		forgetParent(db, 'g', 'p');
		expect(getCategory(db, 'g', a.id)?.staffRoleIds).toEqual(['r2']);
		expect(getCategory(db, 'g', a.id)?.parentId).toBeNull();
		expect(getCategory(db, 'h', b.id)?.staffRoleIds).toEqual(['r1']);
		expect(getCategory(db, 'h', b.id)?.parentId).toBe('p');
	});
});

describe('panels', () => {
	it('adds, lists and removes by message', () => {
		const id = addPanel(db, {
			guildId: 'g',
			channelId: 'c',
			messageId: 'm',
			title: 'T',
		});
		expect(typeof id).toBe('number');
		expect(listPanels(db, 'g')).toHaveLength(1);
		expect(removePanelByMessage(db, 'm')).toBe(true);
		expect(removePanelByMessage(db, 'm')).toBe(false);
	});
});

describe('robustness', () => {
	it('a fresh unattached reservation blocks, an old one self-heals', () => {
		const c = cat('g', 'A');
		const first = reserve('g', 'u', c.id);
		const soon = new Date(Date.now() + 30_000);
		expect(
			reserveTicket(db, { guildId: 'g', ownerId: 'u', categoryId: c.id }, soon)
				.ok,
		).toBe(false);
		const later = new Date(Date.now() + 61_000);
		const r = reserveTicket(
			db,
			{ guildId: 'g', ownerId: 'u', categoryId: c.id },
			later,
		);
		expect(r.ok).toBe(true);
		if (r.ok) expect(r.ticket.id).not.toBe(first.id);
	});

	it('an old attached ticket is never healed away', () => {
		const c = cat('g', 'A');
		const t = reserve('g', 'u', c.id);
		attachChannel(db, t.id, 'chan');
		const later = new Date(Date.now() + 120_000);
		expect(
			reserveTicket(db, { guildId: 'g', ownerId: 'u', categoryId: c.id }, later)
				.ok,
		).toBe(false);
	});

	it('reserves again after deleteTicket', () => {
		const c = cat('g', 'A');
		const t = reserve('g', 'u', c.id);
		deleteTicket(db, t.id);
		expect(
			reserveTicket(db, { guildId: 'g', ownerId: 'u', categoryId: c.id }).ok,
		).toBe(true);
	});

	it('rejects empty names and unknown category ids', () => {
		expect(() => cat('g', '   ')).toThrow('The category name cannot be empty.');
		const c = cat('g', ' Padded ');
		expect(c.name).toBe('Padded');
		expect(() => updateCategory(db, 'g', c.id, { name: ' ' })).toThrow(
			'The category name cannot be empty.',
		);
		expect(() => updateCategory(db, 'g', 9999, { name: 'X' })).toThrow(
			'That category does not exist.',
		);
	});
});
