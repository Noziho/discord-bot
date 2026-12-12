import { type Actor, hasLevel } from '../../core/permissions.js';
import { truncate } from '../../core/text.js';
import type { GuildConfig } from '../../db/guild-config.js';
import type { TicketCategory } from './store.js';

export function padTicketNumber(n: number): string {
	return String(n).padStart(4, '0');
}

export function ticketChannelName(n: number): string {
	return `ticket-${padTicketNumber(n)}`;
}

export function isTicketStaff(
	memberRoleIds: string[],
	category: Pick<TicketCategory, 'staffRoleIds'> | null,
	actor: Actor,
	config: Pick<GuildConfig, 'modRoleIds' | 'adminRoleIds'>,
): boolean {
	if (category?.staffRoleIds.some((r) => memberRoleIds.includes(r)))
		return true;
	return hasLevel(actor, config, 'moderator');
}

export const DEFAULT_TICKET_MESSAGE =
	'Thanks {user}! Describe your request and a staff member will answer soon.';

export function renderTicketMessage(
	template: string | null,
	userId: string,
): string {
	const text = (template ?? DEFAULT_TICKET_MESSAGE).replace(
		/\{user\}/g,
		() => `<@${userId}>`,
	);
	return text.length > 4000 ? text.slice(0, 4000) : text;
}

export type PanelView =
	| { kind: 'button'; categoryId: number }
	| { kind: 'menu'; options: { label: string; value: string }[] }
	| { kind: 'empty' };

export function panelView(
	categories: Pick<TicketCategory, 'id' | 'name'>[],
): PanelView {
	const [first] = categories;
	if (!first) return { kind: 'empty' };
	if (categories.length === 1) return { kind: 'button', categoryId: first.id };
	return {
		kind: 'menu',
		options: categories.map((c) => ({
			label: truncate(c.name, 100),
			value: String(c.id),
		})),
	};
}

export function createRenameLimiter(
	max = 2,
	windowMs = 600_000,
	now: () => number = Date.now,
): {
	tryConsume(
		channelId: string,
	): { ok: true } | { ok: false; retryAfterMs: number };
} {
	const history = new Map<string, number[]>();
	return {
		tryConsume(channelId) {
			const t = now();
			const recent = (history.get(channelId) ?? []).filter(
				(ts) => t - ts < windowMs,
			);
			const oldest = recent[0];
			if (recent.length >= max && oldest !== undefined) {
				history.set(channelId, recent);
				return { ok: false, retryAfterMs: oldest + windowMs - t };
			}
			recent.push(t);
			history.set(channelId, recent);
			return { ok: true };
		},
	};
}
