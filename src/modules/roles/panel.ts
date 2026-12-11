import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	EmbedBuilder,
	resolvePartialEmoji,
	StringSelectMenuBuilder,
	StringSelectMenuOptionBuilder,
} from 'discord.js';
import { COLORS } from '../../core/embeds.js';
import { truncate } from '../../core/text.js';
import type { PanelEntry, PanelMode, RolePanel } from './store.js';

export function planPanelClick(
	mode: PanelMode,
	panelRoleIds: string[],
	memberRoleIds: ReadonlySet<string>,
	clicked: string[],
): { add: string[]; remove: string[] } {
	const add: string[] = [];
	const remove: string[] = [];
	if (mode === 'unique') {
		const target = clicked[0];
		if (target === undefined) return { add, remove };
		if (memberRoleIds.has(target)) {
			remove.push(target);
		} else {
			add.push(target);
			for (const id of panelRoleIds) {
				if (id !== target && memberRoleIds.has(id)) remove.push(id);
			}
		}
		return { add, remove };
	}
	for (const id of clicked) {
		if (!memberRoleIds.has(id)) add.push(id);
		else if (mode === 'normal') remove.push(id);
	}
	return { add, remove };
}

/**
 * The member's final role list after a plan (current - remove + add), or null
 * when nothing would change.
 */
export function applyPlan(
	current: ReadonlySet<string>,
	plan: { add: string[]; remove: string[] },
): string[] | null {
	const final = new Set(current);
	for (const id of plan.remove) final.delete(id);
	for (const id of plan.add) final.add(id);
	const unchanged =
		final.size === current.size && [...final].every((id) => current.has(id));
	return unchanged ? null : [...final];
}

export function describeChange(add: string[], remove: string[]): string {
	const parts: string[] = [];
	if (add.length > 0)
		parts.push(`Added ${add.map((id) => `<@&${id}>`).join(', ')}.`);
	if (remove.length > 0) {
		parts.push(`Removed ${remove.map((id) => `<@&${id}>`).join(', ')}.`);
	}
	return parts.length > 0 ? parts.join(' ') : 'Nothing changed.';
}

export function panelEmbed(
	panel: RolePanel,
	entries: PanelEntry[],
): EmbedBuilder {
	const description =
		entries.length === 0
			? 'No roles yet. Add one with /roles panel add.'
			: entries
					.map(
						(e) =>
							`${e.emoji ? `${e.emoji} ` : ''}<@&${e.roleId}>${e.label ? ` — ${e.label}` : ''}`,
					)
					.join('\n');
	return new EmbedBuilder()
		.setTitle(panel.title)
		.setColor(COLORS.info)
		.setDescription(description);
}

function emojiOf(raw: string): {
	id?: string;
	name?: string;
	animated?: boolean;
} {
	return resolvePartialEmoji(raw) ?? { name: raw };
}

export function panelComponents(
	panel: RolePanel,
	entries: PanelEntry[],
	roleNames: Map<string, string>,
): ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] {
	if (entries.length === 0) return [];
	const text = (e: PanelEntry) =>
		truncate(e.label ?? roleNames.get(e.roleId) ?? 'Role', 80);

	if (panel.type === 'menu') {
		const menu = new StringSelectMenuBuilder()
			.setCustomId(`roles:menu:${panel.id}`)
			.setPlaceholder('Choose your roles')
			.setMinValues(1)
			.setMaxValues(panel.mode === 'unique' ? 1 : entries.length)
			.addOptions(
				entries.map((e) => {
					const option = new StringSelectMenuOptionBuilder()
						.setLabel(text(e))
						.setValue(String(e.id));
					if (e.emoji) option.setEmoji(emojiOf(e.emoji));
					return option;
				}),
			);
		return [
			new ActionRowBuilder<
				ButtonBuilder | StringSelectMenuBuilder
			>().addComponents(menu),
		];
	}

	const rows: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] = [];
	for (let i = 0; i < entries.length; i += 5) {
		const buttons = entries.slice(i, i + 5).map((e) => {
			const button = new ButtonBuilder()
				.setCustomId(`roles:btn:${e.id}`)
				.setStyle(ButtonStyle.Secondary)
				.setLabel(text(e));
			if (e.emoji) button.setEmoji(emojiOf(e.emoji));
			return button;
		});
		rows.push(
			new ActionRowBuilder<
				ButtonBuilder | StringSelectMenuBuilder
			>().addComponents(buttons),
		);
	}
	return rows;
}

const CUSTOM_EMOJI = /^<a?:\w+:(\d+)>$/;

export function parseEmojiInput(
	input: string,
): { key: string; value: string } | null {
	const value = input.trim();
	const custom = CUSTOM_EMOJI.exec(value);
	if (custom?.[1]) return { key: custom[1], value };
	if (value.length < 1 || value.length > 64) return null;
	if (/\s/.test(value)) return null;
	if (/^[\x20-\x7e]+$/.test(value)) return null;
	return { key: value, value };
}

export function reactionKey(emoji: {
	id: string | null;
	name: string | null;
}): string | null {
	return emoji.id ?? emoji.name;
}

/**
 * Keeps only the assignable part of a plan. In unique mode, when the role to
 * add is not assignable nothing is removed either: a member must never lose
 * roles and gain nothing.
 */
export function restrictPlan(
	mode: PanelMode,
	plan: { add: string[]; remove: string[] },
	assignable: ReadonlySet<string>,
): { add: string[]; remove: string[] } {
	if (mode === 'unique' && plan.add.some((id) => !assignable.has(id))) {
		return { add: [], remove: [] };
	}
	return {
		add: plan.add.filter((id) => assignable.has(id)),
		remove: plan.remove.filter((id) => assignable.has(id)),
	};
}
