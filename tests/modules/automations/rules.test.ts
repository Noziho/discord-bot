import { describe, expect, it } from 'vitest';
import {
	type Action,
	actionAllowed,
	type Condition,
	conditionAllowed,
	conditionsMet,
	createRunGate,
	type Facts,
	parseActions,
	parseConditions,
	RUN_GATE_MS,
	TRIGGERS,
} from '../../../src/modules/automations/rules.js';

const facts = (o: Partial<Facts> = {}): Facts => ({
	channelId: 'c1',
	roleIds: new Set(['r1']),
	content: 'Hello World',
	emojiKey: '123',
	...o,
});

describe('conditionAllowed', () => {
	const types: Condition['type'][] = [
		'channel',
		'has-role',
		'lacks-role',
		'contains',
		'emoji',
	];
	const expected: Record<Condition['type'], string[]> = {
		channel: ['message', 'reaction', 'voice-join', 'voice-leave'],
		'has-role': [...TRIGGERS],
		'lacks-role': [...TRIGGERS],
		contains: ['message'],
		emoji: ['reaction'],
	};
	for (const type of types) {
		it(type, () => {
			for (const t of TRIGGERS) {
				expect(conditionAllowed(t, type)).toBe(expected[type].includes(t));
			}
		});
	}
});

describe('actionAllowed', () => {
	const types: Action['type'][] = [
		'send',
		'dm',
		'add-role',
		'remove-role',
		'react',
		'delete',
		'timeout',
	];
	for (const type of types) {
		it(type, () => {
			for (const t of TRIGGERS) {
				const expected =
					type === 'react'
						? t === 'message' || t === 'reaction'
						: type === 'delete'
							? t === 'message'
							: true;
				expect(actionAllowed(t, type)).toBe(expected);
			}
		});
	}
});

describe('conditionsMet', () => {
	it('is true for an empty list', () => {
		expect(conditionsMet([], facts())).toBe(true);
	});
	it('checks each type', () => {
		const m = (c: Condition, f = facts()) => conditionsMet([c], f);
		expect(m({ type: 'channel', channelId: 'c1' })).toBe(true);
		expect(m({ type: 'channel', channelId: 'c2' })).toBe(false);
		expect(m({ type: 'has-role', roleId: 'r1' })).toBe(true);
		expect(m({ type: 'has-role', roleId: 'r2' })).toBe(false);
		expect(m({ type: 'lacks-role', roleId: 'r2' })).toBe(true);
		expect(m({ type: 'lacks-role', roleId: 'r1' })).toBe(false);
		expect(m({ type: 'contains', text: 'WORLD' })).toBe(true);
		expect(m({ type: 'contains', text: 'nope' })).toBe(false);
		expect(m({ type: 'contains', text: 'x' }, facts({ content: null }))).toBe(
			false,
		);
		expect(m({ type: 'emoji', emoji: '<:x:123>' })).toBe(true);
		expect(m({ type: 'emoji', emoji: '<:x:999>' })).toBe(false);
		expect(m({ type: 'emoji', emoji: '👍' }, facts({ emojiKey: '👍' }))).toBe(
			true,
		);
	});
	it('ANDs the conditions', () => {
		const ok: Condition = { type: 'channel', channelId: 'c1' };
		const ko: Condition = { type: 'has-role', roleId: 'zz' };
		expect(conditionsMet([ok, ok], facts())).toBe(true);
		expect(conditionsMet([ok, ko], facts())).toBe(false);
	});
});

describe('parsers', () => {
	it('returns [] on invalid JSON or non-arrays', () => {
		expect(parseConditions('{nope')).toEqual([]);
		expect(parseActions('{"type":"delete"}')).toEqual([]);
	});
	it('drops malformed elements and keeps valid ones', () => {
		const json = JSON.stringify([
			{ type: 'channel', channelId: 'c' },
			{ type: 'channel' },
			{ type: 'bogus' },
			{ type: 'contains', text: 5 },
			null,
			'x',
			{ type: 'toString' },
		]);
		expect(parseConditions(json)).toEqual([
			{ type: 'channel', channelId: 'c' },
		]);
		const acts = JSON.stringify([
			{ type: 'delete' },
			{ type: 'timeout', seconds: '60' },
			{ type: 'timeout', seconds: 60 },
			{ type: 'send', channelId: 'c' },
		]);
		expect(parseActions(acts)).toEqual([
			{ type: 'delete' },
			{ type: 'timeout', seconds: 60 },
		]);
	});
});

describe('createRunGate', () => {
	it('allows one run per automation and member every 5 s', () => {
		const g = createRunGate();
		expect(g.tryRun(1, 'u1', 0)).toBe(true);
		expect(g.tryRun(1, 'u1', RUN_GATE_MS - 1)).toBe(false);
		expect(g.tryRun(1, 'u1', RUN_GATE_MS)).toBe(true);
	});

	it('keeps other automations and members independent', () => {
		const g = createRunGate();
		expect(g.tryRun(1, 'u1', 0)).toBe(true);
		expect(g.tryRun(2, 'u1', 0)).toBe(true);
		expect(g.tryRun(1, 'u2', 0)).toBe(true);
	});
});
