import { describe, expect, it } from 'vitest';
import { UserError } from '../../../src/core/errors.js';
import { createDb } from '../../../src/db/index.js';
import {
	addAction,
	addCondition,
	createAutomation,
	deleteAutomation,
	enabledFor,
	getAutomation,
	listAutomations,
	setEnabled,
} from '../../../src/modules/automations/store.js';

const mk = (db: ReturnType<typeof createDb>, name: string, guildId = 'g') =>
	createAutomation(db, {
		guildId,
		name,
		trigger: 'message',
		triggerRoleId: null,
	});

describe('automations store', () => {
	it('creates disabled and reads back parsed', () => {
		const db = createDb(':memory:');
		mk(db, 'Hello');
		const a = getAutomation(db, 'g', 'hello');
		expect(a).toMatchObject({
			name: 'Hello',
			enabled: false,
			conditions: [],
			actions: [],
		});
		expect(getAutomation(db, 'other', 'hello')).toBeNull();
	});

	it('rejects duplicate names, ignoring case', () => {
		const db = createDb(':memory:');
		mk(db, 'Hello');
		expect(() => mk(db, 'HELLO')).toThrow('already exists');
		mk(db, 'Hello', 'g2');
	});

	it('caps automations at 25', () => {
		const db = createDb(':memory:');
		for (let i = 0; i < 25; i++) mk(db, `a${i}`);
		expect(() => mk(db, 'a25')).toThrow('at most 25 automations');
		mk(db, 'a', 'g2');
	});

	it('caps conditions and actions at 3', () => {
		const db = createDb(':memory:');
		mk(db, 'x');
		for (let i = 0; i < 3; i++) {
			addCondition(db, 'g', 'X', { type: 'has-role', roleId: `r${i}` });
			addAction(db, 'g', 'x', { type: 'delete' });
		}
		expect(() =>
			addCondition(db, 'g', 'x', { type: 'has-role', roleId: 'r' }),
		).toThrow('at most 3 conditions');
		expect(() => addAction(db, 'g', 'x', { type: 'delete' })).toThrow(
			'at most 3 actions',
		);
		expect(getAutomation(db, 'g', 'x')?.conditions).toHaveLength(3);
	});

	it('throws not found', () => {
		const db = createDb(':memory:');
		expect(() => setEnabled(db, 'g', 'no', true)).toThrow(UserError);
		expect(() => addAction(db, 'g', 'no', { type: 'delete' })).toThrow(
			'Automation not found.',
		);
		expect(() =>
			addCondition(db, 'g', 'no', { type: 'channel', channelId: 'c' }),
		).toThrow('Automation not found.');
	});

	it('enabledFor filters by guild, trigger and enabled', () => {
		const db = createDb(':memory:');
		mk(db, 'on');
		mk(db, 'off');
		mk(db, 'other', 'g2');
		createAutomation(db, {
			guildId: 'g',
			name: 'react',
			trigger: 'reaction',
			triggerRoleId: null,
		});
		setEnabled(db, 'g', 'ON', true);
		setEnabled(db, 'g', 'react', true);
		setEnabled(db, 'g2', 'other', true);
		expect(enabledFor(db, 'g', 'message').map((a) => a.name)).toEqual(['on']);
		expect(listAutomations(db, 'g')).toHaveLength(3);
	});

	it('deletes', () => {
		const db = createDb(':memory:');
		mk(db, 'x');
		expect(deleteAutomation(db, 'g', 'X')).toBe(true);
		expect(deleteAutomation(db, 'g', 'x')).toBe(false);
	});
});
