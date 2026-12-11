import { describe, expect, it } from 'vitest';
import {
	canGrantColor,
	colorMenu,
	planColorChange,
} from '../../../src/modules/roles/color.js';
import type { ColorRole } from '../../../src/modules/roles/store.js';

const color = (id: number, name: string, value: number): ColorRole => ({
	id,
	guildId: 'g',
	name,
	color: value,
	roleId: `r${id}`,
});

describe('planColorChange', () => {
	it('swaps colors', () => {
		expect(
			planColorChange(['red', 'blue'], new Set(['red', 'x']), 'blue'),
		).toEqual({ add: ['blue'], remove: ['red'] });
	});
	it('removes every color for "none"', () => {
		expect(
			planColorChange(['red', 'blue'], new Set(['red', 'blue']), null),
		).toEqual({ add: [], remove: ['red', 'blue'] });
	});
	it('does nothing when the color is already worn', () => {
		expect(planColorChange(['red'], new Set(['red']), 'red')).toEqual({
			add: [],
			remove: [],
		});
	});
});

describe('colorMenu', () => {
	it('returns null without colors', () => {
		expect(colorMenu([])).toBeNull();
	});
	it('builds the menu with a "No color" option', () => {
		const row = colorMenu([
			color(1, 'Red', 0xff0000),
			color(2, 'Blue', 0x0000ff),
		]);
		const json = row?.toJSON();
		const menu = json?.components[0] as {
			custom_id: string;
			placeholder: string;
			options: { label: string; description?: string; value: string }[];
		};
		expect(menu.custom_id).toBe('color:pick');
		expect(menu.placeholder).toBe('Choose a color');
		expect(menu.options).toHaveLength(3);
		expect(menu.options[0]).toMatchObject({
			label: 'Red',
			description: '#FF0000',
			value: '1',
		});
		expect(menu.options[2]).toMatchObject({ label: 'No color', value: 'none' });
	});
});

describe('canGrantColor', () => {
	it('always allows "none"', () => {
		expect(canGrantColor(null, new Set())).toBe(true);
	});
	it('allows a color the bot can grant', () => {
		expect(canGrantColor('red', new Set(['red']))).toBe(true);
	});
	it('refuses a color filtered out by the safety check', () => {
		expect(canGrantColor('red', new Set(['blue']))).toBe(false);
	});
});
