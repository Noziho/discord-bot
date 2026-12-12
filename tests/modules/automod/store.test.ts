import { beforeEach, describe, expect, it } from 'vitest';
import { UserError } from '../../../src/core/errors.js';
import { createDb, type Db } from '../../../src/db/index.js';
import { automodConfig } from '../../../src/db/schema.js';
import {
	addDomain,
	addExemption,
	addWords,
	FILTERS,
	getSettings,
	removeDomain,
	removeExemption,
	removeWord,
	setAction,
	setEnabled,
} from '../../../src/modules/automod/store.js';

let db: Db;
const G = 'g1';

beforeEach(() => {
	db = createDb(':memory:');
});

describe('getSettings', () => {
	it('returns defaults for a fresh guild', () => {
		const s = getSettings(db, G);
		expect(FILTERS).toHaveLength(7);
		for (const f of FILTERS) {
			expect(s.rules[f]).toEqual({
				enabled: false,
				action: 'delete',
				timeoutSeconds: 600,
			});
		}
		expect(s.words).toEqual([]);
		expect(s.allowedDomains).toEqual([]);
		expect(s.exemptRoleIds).toEqual([]);
		expect(s.exemptChannelIds).toEqual([]);
	});

	it('treats corrupted JSON as an empty list', () => {
		db.insert(automodConfig)
			.values({ guildId: G, words: '{nope', exemptRoleIds: '"x"' })
			.run();
		const s = getSettings(db, G);
		expect(s.words).toEqual([]);
		expect(s.exemptRoleIds).toEqual([]);
	});
});

describe('rules', () => {
	it('keeps the previous timeout duration when none is given', () => {
		setEnabled(db, G, 'spam', true);
		setAction(db, G, 'spam', 'timeout', 3600);
		setAction(db, G, 'spam', 'warn');
		expect(getSettings(db, G).rules.spam).toEqual({
			enabled: true,
			action: 'warn',
			timeoutSeconds: 3600,
		});
		expect(getSettings(db, 'g2').rules.spam.enabled).toBe(false);
	});
});

describe('words', () => {
	it('dedupes case-insensitively and stores lowercase', () => {
		expect(addWords(db, G, ['Foo', 'foo', 'bar'])).toEqual({
			added: ['foo', 'bar'],
			total: 2,
		});
		expect(addWords(db, G, ['FOO']).added).toEqual([]);
	});

	it('rejects going over 100 and adds nothing', () => {
		addWords(
			db,
			G,
			Array.from({ length: 100 }, (_, i) => `w${i}`),
		);
		expect(() => addWords(db, G, ['extra'])).toThrow(UserError);
		expect(() => addWords(db, G, ['extra'])).toThrow(
			'You can have at most 100 banned words.',
		);
		expect(getSettings(db, G).words).toHaveLength(100);
	});

	it('removes a word case-insensitively', () => {
		addWords(db, G, ['foo']);
		expect(removeWord(db, G, 'FOO')).toBe(true);
		expect(removeWord(db, G, 'foo')).toBe(false);
		addWords(db, G, ['keep']);
		expect(getSettings(db, 'g2').words).toEqual([]);
	});
});

describe('domains', () => {
	it('adds, dedupes, removes and caps at 50', () => {
		expect(addDomain(db, G, 'youtube.com')).toBe(true);
		expect(addDomain(db, G, 'youtube.com')).toBe(false);
		expect(removeDomain(db, G, 'youtube.com')).toBe(true);
		expect(removeDomain(db, G, 'youtube.com')).toBe(false);
		for (let i = 0; i < 50; i++) addDomain(db, G, `d${i}.com`);
		expect(() => addDomain(db, G, 'one-more.com')).toThrow(
			'You can allow at most 50 domains.',
		);
	});
});

describe('exemptions', () => {
	it('adds, dedupes, removes and caps at 25', () => {
		expect(addExemption(db, G, 'role', 'r1')).toBe(true);
		expect(addExemption(db, G, 'role', 'r1')).toBe(false);
		expect(addExemption(db, G, 'channel', 'r1')).toBe(true);
		expect(removeExemption(db, G, 'role', 'r1')).toBe(true);
		expect(removeExemption(db, G, 'role', 'r1')).toBe(false);
		for (let i = 0; i < 25; i++) addExemption(db, G, 'role', `r${i}`);
		expect(() => addExemption(db, G, 'role', 'extra')).toThrow(UserError);
		expect(() => addExemption(db, G, 'role', 'extra')).toThrow(
			'You can exempt at most 25 roles.',
		);
		for (let i = 0; i < 24; i++) addExemption(db, G, 'channel', `c${i}`);
		expect(() => addExemption(db, G, 'channel', 'extra')).toThrow(
			'You can exempt at most 25 channels.',
		);
	});
});
