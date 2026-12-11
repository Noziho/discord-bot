import {
	ActionRowBuilder,
	StringSelectMenuBuilder,
	type StringSelectMenuOptionBuilder,
} from 'discord.js';
import { formatColor } from '../../core/parse.js';
import type { ColorRole } from './store.js';

/** Removes every worn palette color except the chosen one. */
export function planColorChange(
	paletteRoleIds: string[],
	memberRoleIds: ReadonlySet<string>,
	chosenRoleId: string | null,
): { add: string[]; remove: string[] } {
	const remove = paletteRoleIds.filter(
		(id) => memberRoleIds.has(id) && id !== chosenRoleId,
	);
	const add =
		chosenRoleId !== null && !memberRoleIds.has(chosenRoleId)
			? [chosenRoleId]
			: [];
	return { add, remove };
}

/** The color picker menu, or null when the palette is empty. */
export function colorMenu(
	colors: ColorRole[],
): ActionRowBuilder<StringSelectMenuBuilder> | null {
	if (colors.length === 0) return null;
	const menu = new StringSelectMenuBuilder()
		.setCustomId('color:pick')
		.setPlaceholder('Choose a color')
		.addOptions(
			...colors.map(
				(c): ReturnType<StringSelectMenuOptionBuilder['toJSON']> => ({
					label: c.name,
					description: formatColor(c.color),
					value: String(c.id),
				}),
			),
			{ label: 'No color', value: 'none' },
		);
	return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

/** A chosen color can only be applied when the bot may still grant it. */
export function canGrantColor(
	chosenRoleId: string | null,
	allowed: ReadonlySet<string>,
): boolean {
	return chosenRoleId === null || allowed.has(chosenRoleId);
}
