import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../../src/db/index.js';
import {
	addEmbedButton,
	buttonRow,
	getEmbedButton,
	isCustomEmbed,
	listEmbedButtons,
	recordCustomEmbed,
	removeEmbedButton,
} from '../../../src/modules/embeds/buttons.js';

let db: Db;

beforeEach(() => {
	db = createDb(':memory:');
});

const base = {
	guildId: 'g',
	channelId: 'c',
	messageId: 'm',
	label: 'Rules',
	response: 'Be nice',
};

describe('embed buttons', () => {
	it('adds buttons in order and lists them per message', () => {
		const a = addEmbedButton(db, base);
		const b = addEmbedButton(db, { ...base, label: 'FAQ' });
		addEmbedButton(db, { ...base, messageId: 'other' });
		expect(listEmbedButtons(db, 'm').map((x) => x.id)).toEqual([a.id, b.id]);
	});

	it('refuses a sixth button on the same message', () => {
		for (let i = 0; i < 5; i++) addEmbedButton(db, base);
		expect(() => addEmbedButton(db, base)).toThrow(
			'This message already has 5 buttons.',
		);
	});

	it('getEmbedButton returns null for an unknown id', () => {
		expect(getEmbedButton(db, 999)).toBeNull();
	});

	it('buttonRow builds custom ids and truncates labels', () => {
		const b = addEmbedButton(db, { ...base, label: 'L'.repeat(120) });
		const row = buttonRow([b])?.toJSON();
		const btn = row?.components[0] as { custom_id: string; label: string };
		expect(btn.custom_id).toBe(`embed:btn:${b.id}`);
		expect(btn.label).toHaveLength(80);
		expect(buttonRow([])).toBeNull();
	});
});

describe('custom embed registry', () => {
	it('knows only recorded messages', () => {
		expect(isCustomEmbed(db, 'm')).toBe(false);
		recordCustomEmbed(db, { guildId: 'g', channelId: 'c', messageId: 'm' });
		expect(isCustomEmbed(db, 'm')).toBe(true);
		expect(isCustomEmbed(db, 'other')).toBe(false);
	});

	it('recording the same message twice is harmless', () => {
		const e = { guildId: 'g', channelId: 'c', messageId: 'm' };
		recordCustomEmbed(db, e);
		expect(() => recordCustomEmbed(db, e)).not.toThrow();
	});
});

describe('removeEmbedButton', () => {
	it('deletes only the given button', () => {
		const a = addEmbedButton(db, base);
		const b = addEmbedButton(db, { ...base, label: 'FAQ' });
		removeEmbedButton(db, a.id);
		expect(getEmbedButton(db, a.id)).toBeNull();
		expect(getEmbedButton(db, b.id)).not.toBeNull();
	});
});
