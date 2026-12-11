import { and, asc, count, desc, eq, gt, sql } from 'drizzle-orm';
import { UserError } from '../core/errors.js';
import type { Db } from './index.js';
import {
	levelConfig,
	levelMember,
	levelMultiplier,
	levelReward,
} from './schema.js';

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
): { userId: string; xp: number; rank: number }[] {
	// rank() gives tied members the same rank, like rankOf.
	return db
		.select({
			userId: levelMember.userId,
			xp: levelMember.xp,
			rank: sql<number>`rank() over (order by ${levelMember.xp} desc)`,
		})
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

export const DEFAULT_LEVEL_MESSAGE =
	'GG {user}, you reached level **{level}**!';

const MAX_EXCLUSIONS = 25;
const MAX_REWARDS = 25;
const MAX_MULTIPLIERS = 25;

export type LevelConfig = {
	guildId: string;
	announceMode: 'same' | 'channel' | 'off';
	announceChannelId: string | null;
	announceMessage: string;
	rewardMode: 'stack' | 'replace';
	excludedChannelIds: string[];
	excludedRoleIds: string[];
};

type LevelConfigPatch = Partial<
	Omit<
		LevelConfig,
		'guildId' | 'excludedChannelIds' | 'excludedRoleIds' | 'announceMessage'
	> & { announceMessage: string | null }
>;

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

function readConfig(db: Db | Tx, guildId: string): LevelConfig {
	const row = db
		.select()
		.from(levelConfig)
		.where(eq(levelConfig.guildId, guildId))
		.get();
	return {
		guildId,
		announceMode: row?.announceMode ?? 'same',
		announceChannelId: row?.announceChannelId ?? null,
		announceMessage: row?.announceMessage ?? DEFAULT_LEVEL_MESSAGE,
		rewardMode: row?.rewardMode ?? 'stack',
		excludedChannelIds: parseIds(row?.excludedChannelIds),
		excludedRoleIds: parseIds(row?.excludedRoleIds),
	};
}

export function getLevelConfig(db: Db, guildId: string): LevelConfig {
	return readConfig(db, guildId);
}

function upsertConfig(
	db: Db | Tx,
	guildId: string,
	values: Partial<typeof levelConfig.$inferInsert>,
): void {
	const set = { ...values, updatedAt: new Date() };
	db.insert(levelConfig)
		.values({ guildId, ...set })
		.onConflictDoUpdate({ target: levelConfig.guildId, set })
		.run();
}

export function updateLevelConfig(
	db: Db,
	guildId: string,
	patch: LevelConfigPatch,
): void {
	const values: Partial<typeof levelConfig.$inferInsert> = {};
	for (const key of [
		'announceMode',
		'announceChannelId',
		'announceMessage',
		'rewardMode',
	] as const) {
		if (patch[key] !== undefined) {
			(values as Record<string, unknown>)[key] = patch[key];
		}
	}
	upsertConfig(db, guildId, values);
}

export function addExclusion(
	db: Db,
	guildId: string,
	kind: 'channel' | 'role',
	id: string,
): boolean {
	return db.transaction((tx) => {
		const config = readConfig(tx, guildId);
		const list =
			kind === 'channel' ? config.excludedChannelIds : config.excludedRoleIds;
		if (list.includes(id)) return false;
		if (list.length >= MAX_EXCLUSIONS) {
			throw new UserError(
				`You can exclude at most ${MAX_EXCLUSIONS} ${kind}s.`,
			);
		}
		const next = JSON.stringify([...list, id]);
		upsertConfig(
			tx,
			guildId,
			kind === 'channel'
				? { excludedChannelIds: next }
				: { excludedRoleIds: next },
		);
		return true;
	});
}

export function removeExclusion(
	db: Db | Tx,
	guildId: string,
	kind: 'channel' | 'role',
	id: string,
): boolean {
	return db.transaction((tx) => {
		const config = readConfig(tx, guildId);
		const list =
			kind === 'channel' ? config.excludedChannelIds : config.excludedRoleIds;
		if (!list.includes(id)) return false;
		const next = JSON.stringify(list.filter((x) => x !== id));
		upsertConfig(
			tx,
			guildId,
			kind === 'channel'
				? { excludedChannelIds: next }
				: { excludedRoleIds: next },
		);
		return true;
	});
}

export type LevelReward = {
	id: number;
	guildId: string;
	level: number;
	roleId: string;
};

export function listRewards(db: Db, guildId: string): LevelReward[] {
	return db
		.select()
		.from(levelReward)
		.where(eq(levelReward.guildId, guildId))
		.orderBy(asc(levelReward.level), asc(levelReward.id))
		.all();
}

export function addReward(
	db: Db,
	guildId: string,
	level: number,
	roleId: string,
): LevelReward {
	return db.transaction((tx) => {
		const dup = tx
			.select({ id: levelReward.id })
			.from(levelReward)
			.where(
				and(eq(levelReward.guildId, guildId), eq(levelReward.roleId, roleId)),
			)
			.get();
		if (dup) throw new UserError('That role is already a reward.');
		const total = tx
			.select({ n: count() })
			.from(levelReward)
			.where(eq(levelReward.guildId, guildId))
			.get();
		if ((total?.n ?? 0) >= MAX_REWARDS) {
			throw new UserError(`You can have at most ${MAX_REWARDS} rewards.`);
		}
		return tx
			.insert(levelReward)
			.values({ guildId, level, roleId })
			.returning()
			.get();
	});
}

export function removeReward(db: Db, guildId: string, roleId: string): boolean {
	return (
		db
			.delete(levelReward)
			.where(
				and(eq(levelReward.guildId, guildId), eq(levelReward.roleId, roleId)),
			)
			.run().changes > 0
	);
}

export function listMultipliers(
	db: Db,
	guildId: string,
): { roleId: string; value: number }[] {
	return db
		.select({ roleId: levelMultiplier.roleId, value: levelMultiplier.value })
		.from(levelMultiplier)
		.where(eq(levelMultiplier.guildId, guildId))
		.orderBy(asc(levelMultiplier.id))
		.all();
}

export function setMultiplier(
	db: Db,
	guildId: string,
	roleId: string,
	value: number,
): void {
	db.transaction((tx) => {
		const existing = tx
			.select({ id: levelMultiplier.id })
			.from(levelMultiplier)
			.where(
				and(
					eq(levelMultiplier.guildId, guildId),
					eq(levelMultiplier.roleId, roleId),
				),
			)
			.get();
		if (existing) {
			tx.update(levelMultiplier)
				.set({ value })
				.where(eq(levelMultiplier.id, existing.id))
				.run();
			return;
		}
		const total = tx
			.select({ n: count() })
			.from(levelMultiplier)
			.where(eq(levelMultiplier.guildId, guildId))
			.get();
		if ((total?.n ?? 0) >= MAX_MULTIPLIERS) {
			throw new UserError(
				`You can have at most ${MAX_MULTIPLIERS} multipliers.`,
			);
		}
		tx.insert(levelMultiplier).values({ guildId, roleId, value }).run();
	});
}

export function removeMultiplier(
	db: Db,
	guildId: string,
	roleId: string,
): boolean {
	return (
		db
			.delete(levelMultiplier)
			.where(
				and(
					eq(levelMultiplier.guildId, guildId),
					eq(levelMultiplier.roleId, roleId),
				),
			)
			.run().changes > 0
	);
}

/** Drops every reference to a deleted role. */
export function forgetRole(db: Db, guildId: string, roleId: string): void {
	removeReward(db, guildId, roleId);
	removeMultiplier(db, guildId, roleId);
	removeExclusion(db, guildId, 'role', roleId);
}

/** Drops every reference to a deleted channel. */
export function forgetChannel(
	db: Db,
	guildId: string,
	channelId: string,
): void {
	db.transaction((tx) => {
		removeExclusion(tx, guildId, 'channel', channelId);
		tx.update(levelConfig)
			.set({ announceChannelId: null })
			.where(
				and(
					eq(levelConfig.guildId, guildId),
					eq(levelConfig.announceChannelId, channelId),
				),
			)
			.run();
	});
}
