import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../../src/db/index.js';
import {
	addColor,
	addEntry,
	addReactionRole,
	createPanel,
	deleteByMessage,
	deleteByRole,
	deleteColor,
	deleteEntry,
	getColor,
	getEntry,
	getPanel,
	getPanelByMessage,
	getReactionRole,
	listColors,
	listEntries,
	removeColorByName,
	removeEntry,
	removeReactionRole,
} from '../../../src/modules/roles/store.js';

let db: Db;

beforeEach(() => {
	db = createDb(':memory:');
});

function panel(messageId = 'm') {
	return createPanel(db, {
		guildId: 'g',
		channelId: 'c',
		messageId,
		title: 'T',
		type: 'buttons',
		mode: 'normal',
	});
}

describe('role panels', () => {
	it('creates and reads a panel by id and by message', () => {
		const p = panel();
		expect(getPanel(db, p.id)).toEqual(p);
		expect(getPanelByMessage(db, 'm')).toEqual(p);
		expect(getPanel(db, 999)).toBeNull();
		expect(getPanelByMessage(db, 'nope')).toBeNull();
	});

	it('lists entries in id order and removes them', () => {
		const p = panel();
		const a = addEntry(db, {
			panelId: p.id,
			roleId: 'r1',
			emoji: '👍',
			label: 'A',
		});
		const b = addEntry(db, {
			panelId: p.id,
			roleId: 'r2',
			emoji: null,
			label: null,
		});
		expect(listEntries(db, p.id)).toEqual([a, b]);
		expect(getEntry(db, a.id)).toEqual(a);
		expect(removeEntry(db, p.id, 'r1')).toBe(true);
		expect(removeEntry(db, p.id, 'r1')).toBe(false);
		deleteEntry(db, b.id);
		expect(listEntries(db, p.id)).toEqual([]);
	});

	it('rejects a 26th entry', () => {
		const p = panel();
		for (let i = 1; i <= 25; i++) {
			addEntry(db, {
				panelId: p.id,
				roleId: `r${i}`,
				emoji: null,
				label: null,
			});
		}
		expect(() =>
			addEntry(db, { panelId: p.id, roleId: 'r26', emoji: null, label: null }),
		).toThrow('This panel already has 25 roles.');
	});

	it('rejects a role already on the panel', () => {
		const p = panel();
		addEntry(db, { panelId: p.id, roleId: 'r1', emoji: null, label: null });
		expect(() =>
			addEntry(db, { panelId: p.id, roleId: 'r1', emoji: null, label: null }),
		).toThrow('That role is already on this panel.');
	});
});

describe('reaction roles', () => {
	const rr = (emojiKey: string, roleId = 'r') => ({
		guildId: 'g',
		channelId: 'c',
		messageId: 'm',
		emojiKey,
		emoji: emojiKey,
		roleId,
	});

	it('adds, gets and removes a reaction role', () => {
		const r = addReactionRole(db, rr('👍'));
		expect(getReactionRole(db, 'm', '👍')).toEqual(r);
		expect(removeReactionRole(db, 'g', 'm', '👍')).toEqual(r);
		expect(removeReactionRole(db, 'g', 'm', '👍')).toBeNull();
		expect(getReactionRole(db, 'm', '👍')).toBeNull();
	});

	it("does not remove another guild's reaction role", () => {
		const r = addReactionRole(db, rr('👍'));
		expect(removeReactionRole(db, 'other', 'm', '👍')).toBeNull();
		expect(getReactionRole(db, 'm', '👍')).toEqual(r);
	});

	it('rejects a 21st reaction role', () => {
		for (let i = 1; i <= 20; i++) addReactionRole(db, rr(`e${i}`));
		expect(() => addReactionRole(db, rr('e21'))).toThrow(
			'This message already has 20 reaction roles.',
		);
	});

	it('rejects the same emoji twice on a message', () => {
		addReactionRole(db, rr('👍'));
		expect(() => addReactionRole(db, rr('👍', 'other'))).toThrow(
			'That emoji is already used on this message.',
		);
	});
});

describe('color roles', () => {
	it('adds, lists, gets and deletes colors', () => {
		const a = addColor(db, {
			guildId: 'g',
			name: 'Red',
			color: 0xff0000,
			roleId: 'r1',
		});
		const b = addColor(db, {
			guildId: 'g',
			name: 'Blue',
			color: 0x0000ff,
			roleId: 'r2',
		});
		addColor(db, { guildId: 'other', name: 'Red', color: 1, roleId: 'r3' });
		expect(listColors(db, 'g')).toEqual([a, b]);
		expect(getColor(db, a.id)).toEqual(a);
		deleteColor(db, a.id);
		expect(getColor(db, a.id)).toBeNull();
	});

	it('rejects a 25th color', () => {
		for (let i = 1; i <= 24; i++) {
			addColor(db, { guildId: 'g', name: `c${i}`, color: i, roleId: `r${i}` });
		}
		expect(() =>
			addColor(db, { guildId: 'g', name: 'c25', color: 25, roleId: 'r25' }),
		).toThrow('The palette is full (24 colors).');
	});

	it('rejects a duplicate name regardless of case', () => {
		addColor(db, { guildId: 'g', name: 'Red', color: 1, roleId: 'r' });
		expect(() =>
			addColor(db, { guildId: 'g', name: 'rED', color: 2, roleId: 'r2' }),
		).toThrow('A color with that name already exists.');
	});

	it('finds colors by name regardless of case', () => {
		addColor(db, { guildId: 'g', name: 'Red', color: 0xff0000, roleId: 'r' });
		expect(removeColorByName(db, 'g', 'red')?.roleId).toBe('r');
		expect(listColors(db, 'g')).toEqual([]);
		expect(removeColorByName(db, 'g', 'red')).toBeNull();
	});
});

describe('color names with accents', () => {
	it('detects duplicates and finds by name across non-ASCII case', () => {
		addColor(db, { guildId: 'g', name: 'Écarlate', color: 1, roleId: 'r' });
		expect(() =>
			addColor(db, { guildId: 'g', name: 'écarlate', color: 2, roleId: 'r2' }),
		).toThrow('A color with that name already exists.');
		expect(removeColorByName(db, 'g', 'ÉCARLATE')?.roleId).toBe('r');
		expect(listColors(db, 'g')).toEqual([]);
	});
});

describe('cleanup', () => {
	it('leaves another message alone on deleteByMessage', () => {
		const p1 = panel('m');
		const p2 = panel('m2');
		const e2 = addEntry(db, {
			panelId: p2.id,
			roleId: 'r',
			emoji: null,
			label: null,
		});
		addEntry(db, { panelId: p1.id, roleId: 'r', emoji: null, label: null });
		addReactionRole(db, {
			guildId: 'g',
			channelId: 'c',
			messageId: 'm2',
			emojiKey: 'x',
			emoji: 'x',
			roleId: 'r',
		});
		deleteByMessage(db, 'm');
		expect(getPanelByMessage(db, 'm2')).toEqual(p2);
		expect(getEntry(db, e2.id)).toEqual(e2);
		expect(getReactionRole(db, 'm2', 'x')).not.toBeNull();
	});

	it('leaves the same role id in another guild alone on deleteByRole', () => {
		const other = createPanel(db, {
			guildId: 'g2',
			channelId: 'c',
			messageId: 'mo',
			title: 'T',
			type: 'menu',
			mode: 'unique',
		});
		const e = addEntry(db, {
			panelId: other.id,
			roleId: 'r1',
			emoji: null,
			label: null,
		});
		addReactionRole(db, {
			guildId: 'g2',
			channelId: 'c',
			messageId: 'mo',
			emojiKey: 'x',
			emoji: 'x',
			roleId: 'r1',
		});
		const c = addColor(db, {
			guildId: 'g2',
			name: 'Red',
			color: 1,
			roleId: 'r1',
		});
		deleteByRole(db, 'g', 'r1');
		expect(getEntry(db, e.id)).toEqual(e);
		expect(getReactionRole(db, 'mo', 'x')).not.toBeNull();
		expect(getColor(db, c.id)).toEqual(c);
	});

	it('removes everything tied to a deleted message', () => {
		const p = panel();
		const e = addEntry(db, {
			panelId: p.id,
			roleId: 'r1',
			emoji: null,
			label: null,
		});
		addReactionRole(db, {
			guildId: 'g',
			channelId: 'c',
			messageId: 'm',
			emojiKey: '👍',
			emoji: '👍',
			roleId: 'r2',
		});
		deleteByMessage(db, 'm');
		expect(getPanelByMessage(db, 'm')).toBeNull();
		expect(getEntry(db, e.id)).toBeNull();
		expect(getReactionRole(db, 'm', '👍')).toBeNull();
	});

	it('removes everything tied to a deleted role', () => {
		const p = panel();
		const e1 = addEntry(db, {
			panelId: p.id,
			roleId: 'r1',
			emoji: null,
			label: null,
		});
		const e2 = addEntry(db, {
			panelId: p.id,
			roleId: 'r2',
			emoji: null,
			label: null,
		});
		const base = { guildId: 'g', channelId: 'c', messageId: 'm' };
		addReactionRole(db, { ...base, emojiKey: 'a', emoji: 'a', roleId: 'r1' });
		addReactionRole(db, { ...base, emojiKey: 'b', emoji: 'b', roleId: 'r2' });
		const c1 = addColor(db, {
			guildId: 'g',
			name: 'One',
			color: 1,
			roleId: 'r1',
		});
		const c2 = addColor(db, {
			guildId: 'g',
			name: 'Two',
			color: 2,
			roleId: 'r2',
		});
		deleteByRole(db, 'g', 'r1');
		expect(getEntry(db, e1.id)).toBeNull();
		expect(getReactionRole(db, 'm', 'a')).toBeNull();
		expect(getColor(db, c1.id)).toBeNull();
		expect(getEntry(db, e2.id)).toEqual(e2);
		expect(getReactionRole(db, 'm', 'b')?.roleId).toBe('r2');
		expect(getColor(db, c2.id)).toEqual(c2);
	});
});
