import { describe, expect, it } from 'vitest';
import {
	applyPlan,
	describeChange,
	panelComponents,
	panelEmbed,
	parseEmojiInput,
	planPanelClick,
	reactionKey,
	restrictPlan,
} from '../../../src/modules/roles/panel.js';
import type {
	PanelEntry,
	RolePanel,
} from '../../../src/modules/roles/store.js';

const has = (...ids: string[]) => new Set(ids);

const panel = (over: Partial<RolePanel> = {}): RolePanel => ({
	id: 7,
	guildId: 'g',
	channelId: 'c',
	messageId: 'm',
	title: 'Pick roles',
	type: 'buttons',
	mode: 'normal',
	...over,
});

const entries = (n: number): PanelEntry[] =>
	Array.from({ length: n }, (_, i) => ({
		id: i + 1,
		panelId: 7,
		roleId: `r${i + 1}`,
		emoji: null,
		label: null,
	}));

describe('applyPlan', () => {
	it('computes current - remove + add', () => {
		const out = applyPlan(has('a', 'x'), { add: ['b'], remove: ['a'] });
		expect(out?.sort()).toEqual(['b', 'x']);
	});
	it('returns null when nothing changes', () => {
		expect(applyPlan(has('a'), { add: [], remove: [] })).toBeNull();
		expect(applyPlan(has('a'), { add: ['a'], remove: ['z'] })).toBeNull();
	});
	it('can empty the list', () => {
		expect(applyPlan(has('a'), { add: [], remove: ['a'] })).toEqual([]);
	});
});

describe('planPanelClick', () => {
	it('normal mode toggles each clicked role', () => {
		expect(planPanelClick('normal', ['a', 'b'], has('a'), ['a', 'b'])).toEqual({
			add: ['b'],
			remove: ['a'],
		});
	});
	it('unique mode swaps roles', () => {
		expect(
			planPanelClick('unique', ['a', 'b', 'c'], has('a', 'x'), ['b']),
		).toEqual({ add: ['b'], remove: ['a'] });
		expect(planPanelClick('unique', ['a', 'b'], has('b'), ['b'])).toEqual({
			add: [],
			remove: ['b'],
		});
	});
	it('unique mode uses only the first clicked role', () => {
		expect(planPanelClick('unique', ['a', 'b'], has(), ['a', 'b'])).toEqual({
			add: ['a'],
			remove: [],
		});
	});
	it('add-only mode never removes', () => {
		expect(
			planPanelClick('add_only', ['a', 'b'], has('a'), ['a', 'b']),
		).toEqual({ add: ['b'], remove: [] });
		expect(planPanelClick('add_only', ['a'], has('a'), ['a'])).toEqual({
			add: [],
			remove: [],
		});
	});
});

describe('describeChange', () => {
	it('describes changes', () => {
		expect(describeChange(['a'], ['b'])).toBe('Added <@&a>. Removed <@&b>.');
		expect(describeChange(['a', 'b'], [])).toBe('Added <@&a>, <@&b>.');
		expect(describeChange([], ['c'])).toBe('Removed <@&c>.');
		expect(describeChange([], [])).toBe('Nothing changed.');
	});
});

function must<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('expected a value');
	return value;
}

const withEntry = (patch: Partial<PanelEntry>, n = 1): PanelEntry[] =>
	entries(n).map((e, i) => (i === 0 ? { ...e, ...patch } : e));

const firstJson = (rows: ReturnType<typeof panelComponents>) =>
	must(must(rows[0]).components[0]).toJSON() as Record<string, unknown>;

describe('panelEmbed', () => {
	it('lists entries', () => {
		const list = withEntry({ emoji: '👍', label: 'Gamers' }, 2);
		const json = panelEmbed(panel(), list).toJSON();
		expect(json.title).toBe('Pick roles');
		expect(json.color).toBe(0x5865f2);
		expect(json.description).toBe('👍 <@&r1> — Gamers\n<@&r2>');
	});
	it('shows a hint when empty', () => {
		expect(panelEmbed(panel(), []).toJSON().description).toBe(
			'No roles yet. Add one with /roles panel add.',
		);
	});
});

describe('panelComponents', () => {
	it('returns nothing without entries', () => {
		expect(panelComponents(panel(), [], new Map())).toEqual([]);
	});
	it('lays out up to 25 buttons in rows of 5', () => {
		const rows = panelComponents(panel(), entries(12), new Map());
		expect(rows.map((r) => r.components.length)).toEqual([5, 5, 2]);
		const first = firstJson(rows);
		expect(first.custom_id).toBe('roles:btn:1');
		expect(first.style).toBe(2);
	});
	it('puts a unicode emoji on buttons', () => {
		const json = firstJson(
			panelComponents(panel(), withEntry({ emoji: '👍' }), new Map()),
		);
		expect(json.emoji).toMatchObject({ name: '👍' });
	});
	it('parses custom emojis on buttons', () => {
		const json = firstJson(
			panelComponents(
				panel(),
				withEntry({ emoji: '<:pog:123456789012345678>' }),
				new Map(),
			),
		);
		expect(json.emoji).toMatchObject({ id: '123456789012345678', name: 'pog' });
	});
	it('builds a single-choice menu in unique mode', () => {
		const rows = panelComponents(
			panel({ type: 'menu', mode: 'unique' }),
			entries(3),
			new Map(),
		);
		expect(rows).toHaveLength(1);
		const menu = firstJson(rows) as {
			custom_id: string;
			placeholder: string;
			min_values: number;
			max_values: number;
			options: { value: string }[];
		};
		expect(menu.custom_id).toBe('roles:menu:7');
		expect(menu.placeholder).toBe('Choose your roles');
		expect(menu.min_values).toBe(1);
		expect(menu.max_values).toBe(1);
		expect(menu.options.map((o) => o.value)).toEqual(['1', '2', '3']);
	});
	it('allows all entries in a non-unique menu', () => {
		const menu = firstJson(
			panelComponents(panel({ type: 'menu' }), entries(3), new Map()),
		);
		expect(menu.max_values).toBe(3);
	});
	it('parses unicode and custom emojis on menu options', () => {
		const list = entries(3).map((e, i) =>
			i === 0
				? { ...e, emoji: '👍' }
				: i === 1
					? { ...e, emoji: '<a:spin:123456789012345678>' }
					: e,
		);
		const menu = firstJson(
			panelComponents(panel({ type: 'menu' }), list, new Map()),
		) as { options: { emoji?: Record<string, unknown> }[] };
		expect(menu.options[0]?.emoji).toMatchObject({ name: '👍' });
		expect(menu.options[1]?.emoji).toMatchObject({
			id: '123456789012345678',
			name: 'spin',
			animated: true,
		});
		expect(menu.options[2]?.emoji).toBeUndefined();
	});
	it('falls back to the role name, then "Role", for labels', () => {
		const list = withEntry({ label: 'Custom' }, 3);
		const rows = panelComponents(panel(), list, new Map([['r2', 'Named']]));
		const labels = must(rows[0]).components.map(
			(c) => (c.toJSON() as { label: string }).label,
		);
		expect(labels).toEqual(['Custom', 'Named', 'Role']);
	});
	it('truncates long labels to 80 characters', () => {
		const json = firstJson(
			panelComponents(
				panel(),
				withEntry({ label: 'x'.repeat(100) }),
				new Map(),
			),
		);
		expect(String(json.label)).toHaveLength(80);
	});
});

describe('parseEmojiInput', () => {
	it('parses emojis', () => {
		expect(parseEmojiInput('<:pog:123456789012345678>')).toEqual({
			key: '123456789012345678',
			value: '<:pog:123456789012345678>',
		});
		expect(parseEmojiInput('<a:spin:123>')).toEqual({
			key: '123',
			value: '<a:spin:123>',
		});
		expect(parseEmojiInput(' 👍 ')).toEqual({ key: '👍', value: '👍' });
		expect(parseEmojiInput('abc')).toBeNull();
		expect(parseEmojiInput('')).toBeNull();
		expect(parseEmojiInput('👍 👍')).toBeNull();
	});
});

describe('reactionKey', () => {
	it('keys reactions by id, then name', () => {
		expect(reactionKey({ id: '1', name: 'pog' })).toBe('1');
		expect(reactionKey({ id: null, name: '👍' })).toBe('👍');
		expect(reactionKey({ id: null, name: null })).toBeNull();
	});
});

describe('restrictPlan', () => {
	it('filters a normal plan to assignable roles', () => {
		expect(
			restrictPlan('normal', { add: ['a', 'b'], remove: ['c'] }, has('a', 'c')),
		).toEqual({ add: ['a'], remove: ['c'] });
	});

	it('removes nothing in unique mode when the new role is not assignable', () => {
		expect(
			restrictPlan('unique', { add: ['a'], remove: ['b'] }, has('b')),
		).toEqual({ add: [], remove: [] });
	});

	it('keeps a full unique plan when everything is assignable', () => {
		expect(
			restrictPlan('unique', { add: ['a'], remove: ['b'] }, has('a', 'b')),
		).toEqual({ add: ['a'], remove: ['b'] });
	});
});
