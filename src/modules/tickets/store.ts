import {
	and,
	asc,
	eq,
	inArray,
	isNotNull,
	isNull,
	lt,
	ne,
	sql,
} from 'drizzle-orm';
import { UserError } from '../../core/errors.js';
import type { Db } from '../../db/index.js';
import {
	ticket,
	ticketCategory,
	ticketConfig,
	ticketPanel,
} from '../../db/schema.js';

export const MAX_CATEGORIES = 25;
const ORPHAN_TTL_MS = 60_000;

function cleanName(name: string): string {
	const trimmed = name.trim();
	if (!trimmed) throw new UserError('The category name cannot be empty.');
	return trimmed;
}

export type TicketCategory = {
	id: number;
	guildId: string;
	name: string;
	parentId: string | null;
	staffRoleIds: string[];
	welcomeMessage: string | null;
};

export type Ticket = typeof ticket.$inferSelect;

type CategoryRow = typeof ticketCategory.$inferSelect;

function parseIds(raw: string | undefined): string[] {
	if (!raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed)
			? parsed.filter((x): x is string => typeof x === 'string')
			: [];
	} catch {
		return [];
	}
}

function toCategory(row: CategoryRow): TicketCategory {
	return {
		id: row.id,
		guildId: row.guildId,
		name: row.name,
		parentId: row.parentId,
		staffRoleIds: parseIds(row.staffRoleIds),
		welcomeMessage: row.welcomeMessage,
	};
}

// ASCII-only case folding (SQLite-like); good enough for category names.
function normalize(name: string): string {
	return name.trim().replace(/[A-Z]/g, (c) => c.toLowerCase());
}

// --- config ---

export function getTicketConfig(
	db: Db,
	guildId: string,
): { transcriptChannelId: string | null; counter: number } {
	const row = db
		.select()
		.from(ticketConfig)
		.where(eq(ticketConfig.guildId, guildId))
		.get();
	return {
		transcriptChannelId: row?.transcriptChannelId ?? null,
		counter: row?.counter ?? 0,
	};
}

export function setTranscriptChannel(
	db: Db,
	guildId: string,
	channelId: string | null,
): void {
	db.insert(ticketConfig)
		.values({ guildId, transcriptChannelId: channelId })
		.onConflictDoUpdate({
			target: ticketConfig.guildId,
			set: { transcriptChannelId: channelId },
		})
		.run();
}

// --- categories ---

export function listCategories(db: Db, guildId: string): TicketCategory[] {
	return db
		.select()
		.from(ticketCategory)
		.where(eq(ticketCategory.guildId, guildId))
		.orderBy(asc(ticketCategory.id))
		.all()
		.map(toCategory);
}

export function getCategory(
	db: Db,
	guildId: string,
	id: number,
): TicketCategory | null {
	const row = db
		.select()
		.from(ticketCategory)
		.where(and(eq(ticketCategory.guildId, guildId), eq(ticketCategory.id, id)))
		.get();
	return row ? toCategory(row) : null;
}

export function findCategory(
	db: Db,
	guildId: string,
	name: string,
): TicketCategory | null {
	const wanted = normalize(name);
	return (
		listCategories(db, guildId).find((c) => normalize(c.name) === wanted) ??
		null
	);
}

export function addCategory(
	db: Db,
	input: Omit<TicketCategory, 'id'>,
): TicketCategory {
	return db.transaction((tx) => {
		const name = cleanName(input.name);
		const existing = tx
			.select()
			.from(ticketCategory)
			.where(eq(ticketCategory.guildId, input.guildId))
			.all();
		const wanted = normalize(name);
		if (existing.some((c) => normalize(c.name) === wanted)) {
			throw new UserError('A category with that name already exists.');
		}
		if (existing.length >= MAX_CATEGORIES) {
			throw new UserError('You can have at most 25 ticket categories.');
		}
		const row = tx
			.insert(ticketCategory)
			.values({
				guildId: input.guildId,
				name,
				parentId: input.parentId,
				staffRoleIds: JSON.stringify(input.staffRoleIds),
				welcomeMessage: input.welcomeMessage,
			})
			.returning()
			.get();
		return toCategory(row);
	});
}

export function updateCategory(
	db: Db,
	guildId: string,
	id: number,
	patch: Partial<
		Pick<
			TicketCategory,
			'name' | 'parentId' | 'staffRoleIds' | 'welcomeMessage'
		>
	>,
): TicketCategory {
	return db.transaction((tx) => {
		const current = tx
			.select()
			.from(ticketCategory)
			.where(
				and(eq(ticketCategory.guildId, guildId), eq(ticketCategory.id, id)),
			)
			.get();
		if (!current) throw new UserError('That category does not exist.');
		const set: Partial<typeof ticketCategory.$inferInsert> = {};
		if (patch.name !== undefined) {
			const name = cleanName(patch.name);
			const wanted = normalize(name);
			const clash = tx
				.select()
				.from(ticketCategory)
				.where(eq(ticketCategory.guildId, guildId))
				.all()
				.some((c) => c.id !== id && normalize(c.name) === wanted);
			if (clash)
				throw new UserError('A category with that name already exists.');
			set.name = name;
		}
		if (patch.parentId !== undefined) set.parentId = patch.parentId;
		if (patch.staffRoleIds !== undefined) {
			set.staffRoleIds = JSON.stringify(patch.staffRoleIds);
		}
		if (patch.welcomeMessage !== undefined) {
			set.welcomeMessage = patch.welcomeMessage;
		}
		if (Object.keys(set).length === 0) return toCategory(current);
		const row = tx
			.update(ticketCategory)
			.set(set)
			.where(eq(ticketCategory.id, id))
			.returning()
			.get();
		return toCategory(row);
	});
}

export function removeCategory(db: Db, guildId: string, id: number): boolean {
	const res = db
		.delete(ticketCategory)
		.where(and(eq(ticketCategory.guildId, guildId), eq(ticketCategory.id, id)))
		.run();
	return res.changes > 0;
}

export function forgetRole(db: Db, guildId: string, roleId: string): void {
	db.transaction((tx) => {
		const rows = tx
			.select()
			.from(ticketCategory)
			.where(eq(ticketCategory.guildId, guildId))
			.all();
		for (const row of rows) {
			const ids = parseIds(row.staffRoleIds);
			if (!ids.includes(roleId)) continue;
			tx.update(ticketCategory)
				.set({ staffRoleIds: JSON.stringify(ids.filter((r) => r !== roleId)) })
				.where(eq(ticketCategory.id, row.id))
				.run();
		}
	});
}

export function forgetParent(db: Db, guildId: string, parentId: string): void {
	db.update(ticketCategory)
		.set({ parentId: null })
		.where(
			and(
				eq(ticketCategory.guildId, guildId),
				eq(ticketCategory.parentId, parentId),
			),
		)
		.run();
}

// --- panels ---

export function addPanel(
	db: Db,
	input: {
		guildId: string;
		channelId: string;
		messageId: string;
		title: string;
	},
): number {
	return db.insert(ticketPanel).values(input).returning().get().id;
}

export function listPanels(db: Db, guildId: string) {
	return db
		.select()
		.from(ticketPanel)
		.where(eq(ticketPanel.guildId, guildId))
		.orderBy(asc(ticketPanel.id))
		.all();
}

export function removePanelByMessage(db: Db, messageId: string): boolean {
	const res = db
		.delete(ticketPanel)
		.where(eq(ticketPanel.messageId, messageId))
		.run();
	return res.changes > 0;
}

// --- tickets ---

// One synchronous transaction: the check, counter bump and insert cannot interleave.
export function reserveTicket(
	db: Db,
	input: {
		guildId: string;
		ownerId: string;
		categoryId: number;
		ownerTag?: string;
		reason?: string;
	},
	now: Date = new Date(),
): { ok: true; ticket: Ticket } | { ok: false; existing: Ticket } {
	return db.transaction((tx) => {
		// Self-heal: a reservation whose channel was never attached (crash) expires.
		tx.delete(ticket)
			.where(
				and(
					eq(ticket.guildId, input.guildId),
					eq(ticket.ownerId, input.ownerId),
					eq(ticket.status, 'open'),
					isNull(ticket.channelId),
					lt(ticket.createdAt, new Date(now.getTime() - ORPHAN_TTL_MS)),
				),
			)
			.run();
		const existing = tx
			.select()
			.from(ticket)
			.where(
				and(
					eq(ticket.guildId, input.guildId),
					eq(ticket.ownerId, input.ownerId),
					inArray(ticket.status, ['open', 'closing']),
				),
			)
			.orderBy(asc(ticket.id))
			.get();
		if (existing) return { ok: false as const, existing };
		const cfg = tx
			.insert(ticketConfig)
			.values({ guildId: input.guildId, counter: 1 })
			.onConflictDoUpdate({
				target: ticketConfig.guildId,
				set: { counter: sql`${ticketConfig.counter} + 1` },
			})
			.returning({ counter: ticketConfig.counter })
			.get();
		const created = tx
			.insert(ticket)
			.values({
				guildId: input.guildId,
				number: cfg.counter,
				ownerId: input.ownerId,
				categoryId: input.categoryId,
				ownerTag: input.ownerTag ?? null,
				reason: input.reason ?? null,
				status: 'open',
			})
			.returning()
			.get();
		return { ok: true as const, ticket: created };
	});
}

export function attachChannel(
	db: Db,
	ticketId: number,
	channelId: string,
): boolean {
	const res = db
		.update(ticket)
		.set({ channelId })
		.where(eq(ticket.id, ticketId))
		.run();
	return res.changes > 0;
}

export function deleteTicket(db: Db, ticketId: number): void {
	db.delete(ticket).where(eq(ticket.id, ticketId)).run();
}

export function getTicketByChannel(db: Db, channelId: string): Ticket | null {
	return (
		db.select().from(ticket).where(eq(ticket.channelId, channelId)).get() ??
		null
	);
}

export function setClaimed(db: Db, ticketId: number, userId: string): boolean {
	const res = db
		.update(ticket)
		.set({ claimedBy: userId })
		.where(and(eq(ticket.id, ticketId), isNull(ticket.claimedBy)))
		.run();
	return res.changes > 0;
}

export function markClosing(db: Db, ticketId: number, at: Date): boolean {
	const res = db
		.update(ticket)
		.set({ status: 'closing', closingAt: at })
		.where(and(eq(ticket.id, ticketId), eq(ticket.status, 'open')))
		.run();
	return res.changes > 0;
}

export function closeByChannel(db: Db, channelId: string): boolean {
	const res = db
		.update(ticket)
		.set({ status: 'closed' })
		.where(and(eq(ticket.channelId, channelId), ne(ticket.status, 'closed')))
		.run();
	return res.changes > 0;
}

export function listClosingBefore(db: Db, before: Date): Ticket[] {
	return db
		.select()
		.from(ticket)
		.where(and(eq(ticket.status, 'closing'), lt(ticket.closingAt, before)))
		.orderBy(asc(ticket.id))
		.all();
}

export function listClosing(db: Db): Ticket[] {
	return db
		.select()
		.from(ticket)
		.where(eq(ticket.status, 'closing'))
		.orderBy(asc(ticket.id))
		.all();
}

/** Open tickets that have a channel attached (used to detect deleted channels). */
export function listOpenWithChannel(db: Db): Ticket[] {
	return db
		.select()
		.from(ticket)
		.where(and(eq(ticket.status, 'open'), isNotNull(ticket.channelId)))
		.orderBy(asc(ticket.id))
		.all();
}
