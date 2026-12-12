import {
	type OverwriteResolvable,
	OverwriteType,
	PermissionFlagsBits,
} from 'discord.js';
import { createCooldown } from '../../core/cooldown.js';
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
	/** Gives back the most recent slot (the rename did not happen). */
	refund(channelId: string): void;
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
		refund(channelId) {
			history.get(channelId)?.pop();
		},
	};
}

/** Parses a positive safe-integer id from a custom id part. */
export function parseId(raw: string | undefined): number | null {
	if (raw === undefined || !/^[1-9]\d{0,15}$/.test(raw)) return null;
	const n = Number(raw);
	return Number.isSafeInteger(n) ? n : null;
}

export const TICKET_PERMS = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.ReadMessageHistory,
	PermissionFlagsBits.AttachFiles,
	PermissionFlagsBits.EmbedLinks,
];

/** Permission overwrites of a new ticket channel (roleIds are deduped, @everyone dropped). */
export function ticketOverwrites(input: {
	guildId: string;
	ownerId: string;
	botId: string;
	roleIds: string[];
}): OverwriteResolvable[] {
	const roles = [...new Set(input.roleIds)].filter((r) => r !== input.guildId);
	return [
		{
			id: input.guildId,
			type: OverwriteType.Role,
			deny: [PermissionFlagsBits.ViewChannel],
		},
		{ id: input.ownerId, type: OverwriteType.Member, allow: TICKET_PERMS },
		...roles.map((id) => ({
			id,
			type: OverwriteType.Role,
			allow: TICKET_PERMS,
		})),
		{
			id: input.botId,
			type: OverwriteType.Member,
			allow: [...TICKET_PERMS, PermissionFlagsBits.ManageChannels],
		},
	];
}

export const CLOSE_COOLDOWN_MS = 60_000;

/** Anti-flood: per `guildId:userId`, consumed when a ticket is closed. */
export const closeCooldown = createCooldown(CLOSE_COOLDOWN_MS);

export function closeCooldownKey(guildId: string, userId: string): string {
	return `${guildId}:${userId}`;
}

/** "1 minute" / "N minutes" (rounded up, at least 1). */
export function formatMinutes(ms: number): string {
	const n = Math.max(1, Math.ceil(ms / 60_000));
	return n === 1 ? '1 minute' : `${n} minutes`;
}

export function closeCooldownMessage(retryAfterMs: number): string {
	const n = Math.max(1, Math.ceil(retryAfterMs / 1000));
	return `You just closed a ticket. Try again in ${n} ${n === 1 ? 'second' : 'seconds'}.`;
}

/** User-facing message for a failed ticket channel creation, or null if unknown. */
export function channelCreateErrorMessage(code: unknown): string | null {
	if (code === 30013 || code === 50035) {
		return 'Could not create the ticket channel: the server or the ticket category is full. Ask an admin.';
	}
	if (code === 50013 || code === 50001) {
		return 'I need the Manage Channels permission to open tickets.';
	}
	return null;
}
