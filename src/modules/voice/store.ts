import { and, count, eq } from 'drizzle-orm';
import { UserError } from '../../core/errors.js';
import type { Db } from '../../db/index.js';
import {
	type CounterType,
	counterTypes,
	voiceCounter,
	voiceHub,
	voiceTemp,
} from '../../db/schema.js';

export type { CounterType };
export { counterTypes };

export const MAX_HUBS = 10;
export const MAX_COUNTERS = 10;

export type TempRow = typeof voiceTemp.$inferSelect;
export type CounterRow = typeof voiceCounter.$inferSelect;
export type HubRow = typeof voiceHub.$inferSelect;

export function addHub(db: Db, guildId: string, channelId: string): void {
	db.transaction((tx) => {
		const n =
			tx
				.select({ n: count() })
				.from(voiceHub)
				.where(eq(voiceHub.guildId, guildId))
				.get()?.n ?? 0;
		if (n >= MAX_HUBS) {
			throw new UserError(`You can have at most ${MAX_HUBS} voice hubs.`);
		}
		tx.insert(voiceHub)
			.values({ guildId, channelId })
			.onConflictDoNothing()
			.run();
	});
}

export function isHub(db: Db, channelId: string): boolean {
	return (
		db
			.select({ id: voiceHub.id })
			.from(voiceHub)
			.where(eq(voiceHub.channelId, channelId))
			.get() !== undefined
	);
}

export function listHubs(db: Db, guildId: string): HubRow[] {
	return db.select().from(voiceHub).where(eq(voiceHub.guildId, guildId)).all();
}

export function removeHub(db: Db, guildId: string, channelId: string): boolean {
	return (
		db
			.delete(voiceHub)
			.where(
				and(eq(voiceHub.guildId, guildId), eq(voiceHub.channelId, channelId)),
			)
			.returning()
			.all().length > 0
	);
}

export function addTemp(
	db: Db,
	input: { guildId: string; channelId: string; ownerId: string },
): void {
	db.insert(voiceTemp).values(input).run();
}

export function getTemp(db: Db, channelId: string): TempRow | null {
	return (
		db
			.select()
			.from(voiceTemp)
			.where(eq(voiceTemp.channelId, channelId))
			.get() ?? null
	);
}

export function tempOwnedBy(
	db: Db,
	guildId: string,
	ownerId: string,
): TempRow | null {
	return (
		db
			.select()
			.from(voiceTemp)
			.where(
				and(eq(voiceTemp.guildId, guildId), eq(voiceTemp.ownerId, ownerId)),
			)
			.get() ?? null
	);
}

export function setTempOwner(db: Db, channelId: string, ownerId: string): void {
	db.update(voiceTemp)
		.set({ ownerId })
		.where(eq(voiceTemp.channelId, channelId))
		.run();
}

export function removeTemp(db: Db, channelId: string): boolean {
	return (
		db
			.delete(voiceTemp)
			.where(eq(voiceTemp.channelId, channelId))
			.returning()
			.all().length > 0
	);
}

export function listTemps(db: Db): TempRow[] {
	return db.select().from(voiceTemp).all();
}

export function addCounter(
	db: Db,
	input: { guildId: string; channelId: string; type: CounterType },
): void {
	db.transaction((tx) => {
		const n =
			tx
				.select({ n: count() })
				.from(voiceCounter)
				.where(eq(voiceCounter.guildId, input.guildId))
				.get()?.n ?? 0;
		if (n >= MAX_COUNTERS) {
			throw new UserError(`You can have at most ${MAX_COUNTERS} counters.`);
		}
		tx.insert(voiceCounter).values(input).run();
	});
}

export function getCounter(db: Db, channelId: string): CounterRow | null {
	return (
		db
			.select()
			.from(voiceCounter)
			.where(eq(voiceCounter.channelId, channelId))
			.get() ?? null
	);
}

export function listCounters(db: Db): CounterRow[] {
	return db.select().from(voiceCounter).all();
}

export function removeCounter(
	db: Db,
	guildId: string,
	channelId: string,
): boolean {
	return (
		db
			.delete(voiceCounter)
			.where(
				and(
					eq(voiceCounter.guildId, guildId),
					eq(voiceCounter.channelId, channelId),
				),
			)
			.returning()
			.all().length > 0
	);
}

export function forgetChannel(db: Db, channelId: string): void {
	db.transaction((tx) => {
		tx.delete(voiceHub).where(eq(voiceHub.channelId, channelId)).run();
		tx.delete(voiceTemp).where(eq(voiceTemp.channelId, channelId)).run();
		tx.delete(voiceCounter).where(eq(voiceCounter.channelId, channelId)).run();
	});
}
