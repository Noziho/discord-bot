import { describe, expect, it } from 'vitest';
import {
	describeChange,
	panelComponents,
	panelEmbed,
	parseEmojiInput,
	planPanelClick,
	reactionKey,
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

describe('panelEmbed', () => {
	it('lists entries', () => {
		const list = entries(2);
		list[0] = { ...list[0]!, emoji: '👍', label: 'Gamers' };
		const json = panelEmbed(panel(), list).toJSON();
		expect(json.title).toBe('Pick roles');
		expect(json.color).toBe(0x5865f2);
		expect(json.description).toBe('`👍 `<@&r1>` — Gamers`\n<@&r2>');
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
		const first = rows[0]!.components[0]!.toJSON() as {
			custom_id: string;
			style: number;
		};
		expect(first.custom_id).toBe('roles:btn:1');
		expect(first.style).toBe(2);
	});
	it('puts the emoji on buttons when present', () => {
		const list = entries(1);
		list[0] = { ...list[0]!, emoji: '👍' };
		const btn = panelComponents(
			panel(),
			list,
			new Map(),
		)[0]!.components[0]!.toJSON() as {
			emoji?: { name: string };
		};
		expect(btn.emoji?.name).toBe('👍');
	});
	it('builds a single-choice menu in unique mode', () => {
		const rows = panelComponents(
			panel({ type: 'menu', mode: 'unique' }),
			entries(3),
			new Map(),
		);
		expect(rows).toHaveLength(1);
		const menu = rows[0]!.components[0]!.toJSON() as {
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
		const menu = panelComponents(
			panel({ type: 'menu' }),
			entries(3),
			new Map(),
		)[0]!.components[0]!.toJSON() as { max_values: number };
		expect(menu.max_values).toBe(3);
	});
	it('falls back to the role name, then "Role", for labels', () => {
		const list = entries(3);
		list[0] = { ...list[0]!, label: 'Custom' };
		const rows = panelComponents(panel(), list, new Map([['r2', 'Named']]));
		const labels = rows[0]!.components.map(
			(c) => (c.toJSON() as { label: string }).label,
		);
		expect(labels).toEqual(['Custom', 'Named', 'Role']);
	});
	it('truncates long labels to 80 characters', () => {
		const list = entries(1);
		list[0] = { ...list[0]!, label: 'x'.repeat(100) };
		const btn = panelComponents(
			panel(),
			list,
			new Map(),
		)[0]!.components[0]!.toJSON() as {
			label: string;
		};
		expect(btn.label).toHaveLength(80);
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
