import { and, asc, count, desc, eq, gt, sql } from 'drizzle-orm';
import type { Db } from './index.js';
import { levelMember } from './schema.js';

// Accepts either the root db or a transaction handle.
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

function readXp(db: Db | Tx, guildId: string, userId: string): number {
	const row = db
		.select({ xp: levelMember.xp })
		.from(levelMember)
		.where(
			and(eq(levelMember.guildId, guildId), eq(levelMember.userId, userId)),
		)
		.get();
	return row?.xp ?? 0;
}

function applyDelta(
	tx: Db | Tx,
	guildId: string,
	userId: string,
	delta: number,
): { before: number; after: number } {
	const before = readXp(tx, guildId, userId);
	const after = Math.max(0, before + delta);
	tx.insert(levelMember)
		.values({ guildId, userId, xp: after })
		.onConflictDoUpdate({
			target: [levelMember.guildId, levelMember.userId],
			set: { xp: after },
		})
		.run();
	return { before, after };
}

export function getXp(db: Db, guildId: string, userId: string): number {
	return readXp(db, guildId, userId);
}

export function addXp(
	db: Db,
	guildId: string,
	userId: string,
	delta: number,
): { before: number; after: number } {
	return db.transaction((tx) => applyDelta(tx, guildId, userId, delta));
}

export function addXpMany(
	db: Db,
	guildId: string,
	gains: { userId: string; amount: number }[],
): { userId: string; before: number; after: number }[] {
	return db.transaction((tx) =>
		gains.map((g) => ({
			userId: g.userId,
			...applyDelta(tx, guildId, g.userId, g.amount),
		})),
	);
}

export function setXp(
	db: Db,
	guildId: string,
	userId: string,
	xp: number,
): void {
	const value = Math.max(0, xp);
	db.insert(levelMember)
		.values({ guildId, userId, xp: value })
		.onConflictDoUpdate({
			target: [levelMember.guildId, levelMember.userId],
			set: { xp: value },
		})
		.run();
}

export function resetMember(db: Db, guildId: string, userId: string): void {
	db.delete(levelMember)
		.where(
			and(eq(levelMember.guildId, guildId), eq(levelMember.userId, userId)),
		)
		.run();
}

export function resetGuild(db: Db, guildId: string): number {
	return db.delete(levelMember).where(eq(levelMember.guildId, guildId)).run()
		.changes;
}

/** Rank is 1 + members with strictly more XP; null when the member has no XP. */
export function rankOf(db: Db, guildId: string, userId: string): number | null {
	const xp = readXp(db, guildId, userId);
	if (xp <= 0) return null;
	const row = db
		.select({ n: count() })
		.from(levelMember)
		.where(and(eq(levelMember.guildId, guildId), gt(levelMember.xp, xp)))
		.get();
	return (row?.n ?? 0) + 1;
}

export function topPage(
	db: Db,
	guildId: string,
	page: number,
	pageSize = 10,
): { userId: string; xp: number }[] {
	return db
		.select({ userId: levelMember.userId, xp: levelMember.xp })
		.from(levelMember)
		.where(and(eq(levelMember.guildId, guildId), gt(levelMember.xp, 0)))
		.orderBy(desc(levelMember.xp), asc(levelMember.userId))
		.limit(pageSize)
		.offset(page * pageSize)
		.all();
}

export function rankedCount(db: Db, guildId: string): number {
	const row = db
		.select({ n: sql<number>`count(*)` })
		.from(levelMember)
		.where(and(eq(levelMember.guildId, guildId), gt(levelMember.xp, 0)))
		.get();
	return row?.n ?? 0;
}
