import { and, asc, count, eq } from 'drizzle-orm';
import { UserError } from '../../core/errors.js';
import type { Db } from '../../db/index.js';
import { giveaway, giveawayEntry } from '../../db/schema.js';

export const MAX_ACTIVE = 25;

export type Giveaway = {
	id: number;
	guildId: string;
	channelId: string;
	messageId: string | null;
	hostId: string;
	prize: string;
	winnerCount: number;
	endsAt: Date;
	requiredRoleId: string | null;
	requiredLevel: number | null;
	status: 'open' | 'ended' | 'cancelled';
	taskId: number | null;
	winnerIds: string[];
};

type GiveawayRow = typeof giveaway.$inferSelect;

function parseIds(raw: string): string[] {
	try {
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed)
			? parsed.filter((x): x is string => typeof x === 'string')
			: [];
	} catch {
		return [];
	}
}

function toGiveaway(row: GiveawayRow): Giveaway {
	return {
		id: row.id,
		guildId: row.guildId,
		channelId: row.channelId,
		messageId: row.messageId,
		hostId: row.hostId,
		prize: row.prize,
		winnerCount: row.winnerCount,
		endsAt: row.endsAt,
		requiredRoleId: row.requiredRoleId,
		requiredLevel: row.requiredLevel,
		status: row.status,
		taskId: row.taskId,
		winnerIds: parseIds(row.winnerIds),
	};
}

export function createGiveaway(
	db: Db,
	input: Omit<Giveaway, 'id' | 'messageId' | 'status' | 'taskId' | 'winnerIds'>,
): Giveaway {
	return db.transaction((tx) => {
		const running = tx
			.select({ n: count() })
			.from(giveaway)
			.where(
				and(eq(giveaway.guildId, input.guildId), eq(giveaway.status, 'open')),
			)
			.get();
		if ((running?.n ?? 0) >= MAX_ACTIVE) {
			throw new UserError('You can have at most 25 running giveaways.');
		}
		const row = tx
			.insert(giveaway)
			.values({
				guildId: input.guildId,
				channelId: input.channelId,
				hostId: input.hostId,
				prize: input.prize,
				winnerCount: input.winnerCount,
				endsAt: input.endsAt,
				requiredRoleId: input.requiredRoleId,
				requiredLevel: input.requiredLevel,
			})
			.returning()
			.get();
		return toGiveaway(row);
	});
}

export function attachGiveaway(
	db: Db,
	id: number,
	messageId: string,
	taskId: number,
): void {
	db.update(giveaway)
		.set({ messageId, taskId })
		.where(eq(giveaway.id, id))
		.run();
}

export function deleteGiveaway(db: Db, id: number): void {
	db.transaction((tx) => {
		tx.delete(giveawayEntry).where(eq(giveawayEntry.giveawayId, id)).run();
		tx.delete(giveaway).where(eq(giveaway.id, id)).run();
	});
}

export function getGiveaway(
	db: Db,
	guildId: string,
	id: number,
): Giveaway | null {
	const row = db
		.select()
		.from(giveaway)
		.where(and(eq(giveaway.guildId, guildId), eq(giveaway.id, id)))
		.get();
	return row ? toGiveaway(row) : null;
}

export function listOpen(db: Db, guildId: string): Giveaway[] {
	return db
		.select()
		.from(giveaway)
		.where(and(eq(giveaway.guildId, guildId), eq(giveaway.status, 'open')))
		.orderBy(asc(giveaway.endsAt), asc(giveaway.id))
		.all()
		.map(toGiveaway);
}

// One synchronous transaction: rapid clicks cannot interleave or duplicate.
// Returns null when the giveaway is not open (ended, cancelled or unknown).
export function toggleEntry(
	db: Db,
	giveawayId: number,
	userId: string,
): { joined: boolean; count: number } | null {
	return db.transaction((tx) => {
		const row = tx
			.select({ status: giveaway.status })
			.from(giveaway)
			.where(eq(giveaway.id, giveawayId))
			.get();
		if (row?.status !== 'open') return null;
		const where = and(
			eq(giveawayEntry.giveawayId, giveawayId),
			eq(giveawayEntry.userId, userId),
		);
		const removed = tx.delete(giveawayEntry).where(where).run();
		const joined = removed.changes === 0;
		if (joined) tx.insert(giveawayEntry).values({ giveawayId, userId }).run();
		const total = tx
			.select({ n: count() })
			.from(giveawayEntry)
			.where(eq(giveawayEntry.giveawayId, giveawayId))
			.get();
		return { joined, count: total?.n ?? 0 };
	});
}

export function entryCount(db: Db, giveawayId: number): number {
	const total = db
		.select({ n: count() })
		.from(giveawayEntry)
		.where(eq(giveawayEntry.giveawayId, giveawayId))
		.get();
	return total?.n ?? 0;
}

export function listEntries(db: Db, giveawayId: number): string[] {
	return db
		.select({ userId: giveawayEntry.userId })
		.from(giveawayEntry)
		.where(eq(giveawayEntry.giveawayId, giveawayId))
		.all()
		.map((r) => r.userId);
}

export function finishGiveaway(
	db: Db,
	id: number,
	winnerIds: string[],
	now: Date = new Date(),
): boolean {
	return db.transaction((tx) => {
		const row = tx.select().from(giveaway).where(eq(giveaway.id, id)).get();
		if (row?.status !== 'open') return false;
		const endsAt = row.endsAt.getTime() > now.getTime() ? now : row.endsAt;
		const res = tx
			.update(giveaway)
			.set({ status: 'ended', winnerIds: JSON.stringify(winnerIds), endsAt })
			.where(and(eq(giveaway.id, id), eq(giveaway.status, 'open')))
			.run();
		return res.changes > 0;
	});
}

export function setTaskId(db: Db, id: number, taskId: number): void {
	db.update(giveaway).set({ taskId }).where(eq(giveaway.id, id)).run();
}

export function addWinners(db: Db, id: number, winnerIds: string[]): string[] {
	return db.transaction((tx) => {
		const row = tx.select().from(giveaway).where(eq(giveaway.id, id)).get();
		if (!row) return [];
		const merged = [...new Set([...parseIds(row.winnerIds), ...winnerIds])];
		tx.update(giveaway)
			.set({ winnerIds: JSON.stringify(merged) })
			.where(eq(giveaway.id, id))
			.run();
		return merged;
	});
}

export function cancelGiveaway(db: Db, id: number): Giveaway | null {
	const row = db
		.update(giveaway)
		.set({ status: 'cancelled' })
		.where(and(eq(giveaway.id, id), eq(giveaway.status, 'open')))
		.returning()
		.get();
	return row ? toGiveaway(row) : null;
}

export function cancelByMessage(db: Db, messageId: string): Giveaway | null {
	const row = db
		.update(giveaway)
		.set({ status: 'cancelled' })
		.where(and(eq(giveaway.messageId, messageId), eq(giveaway.status, 'open')))
		.returning()
		.get();
	return row ? toGiveaway(row) : null;
}

export function cancelByChannel(db: Db, channelId: string): Giveaway[] {
	return db
		.update(giveaway)
		.set({ status: 'cancelled' })
		.where(and(eq(giveaway.channelId, channelId), eq(giveaway.status, 'open')))
		.returning()
		.all()
		.map(toGiveaway);
}
