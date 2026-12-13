import { and, asc, eq, gte, lt, sql } from 'drizzle-orm';
import type { Db } from '../../db/index.js';
import { statsDaily, statsMemberDaily } from '../../db/schema.js';

export type GuildField = 'joins' | 'leaves' | 'messages' | 'voiceMinutes';
export type MemberField = 'messages' | 'voiceMinutes';

export function bumpGuild(
	db: Db,
	guildId: string,
	day: string,
	field: GuildField,
	by = 1,
): void {
	db.insert(statsDaily)
		.values({ guildId, day, [field]: by })
		.onConflictDoUpdate({
			target: [statsDaily.guildId, statsDaily.day],
			set: { [field]: sql`${statsDaily[field]} + ${by}` },
		})
		.run();
}

export function bumpMember(
	db: Db,
	guildId: string,
	userId: string,
	day: string,
	field: MemberField,
	by = 1,
): void {
	db.insert(statsMemberDaily)
		.values({ guildId, userId, day, [field]: by })
		.onConflictDoUpdate({
			target: [
				statsMemberDaily.guildId,
				statsMemberDaily.userId,
				statsMemberDaily.day,
			],
			set: { [field]: sql`${statsMemberDaily[field]} + ${by}` },
		})
		.run();
}

export function addVoiceMinutes(
	db: Db,
	guildId: string,
	userIds: string[],
	day: string,
): void {
	db.transaction((tx) => {
		const t = tx as unknown as Db; // the sync transaction handle has the same API as Db
		if (userIds.length > 0) {
			bumpGuild(t, guildId, day, 'voiceMinutes', userIds.length);
		}
		for (const userId of userIds) {
			bumpMember(t, guildId, userId, day, 'voiceMinutes');
		}
	});
}

export function bumpMessage(
	db: Db,
	guildId: string,
	userId: string,
	day: string,
): void {
	db.transaction((tx) => {
		const t = tx as unknown as Db; // the sync transaction handle has the same API as Db
		bumpGuild(t, guildId, day, 'messages');
		bumpMember(t, guildId, userId, day, 'messages');
	});
}

export function guildDays(db: Db, guildId: string, fromDay: string) {
	return db
		.select()
		.from(statsDaily)
		.where(and(eq(statsDaily.guildId, guildId), gte(statsDaily.day, fromDay)))
		.orderBy(asc(statsDaily.day))
		.all();
}

export function memberTotals(
	db: Db,
	guildId: string,
	userId: string,
	fromDay: string,
): { messages: number; voiceMinutes: number } {
	const row = db
		.select({
			messages: sql<number>`coalesce(sum(${statsMemberDaily.messages}), 0)`,
			voiceMinutes: sql<number>`coalesce(sum(${statsMemberDaily.voiceMinutes}), 0)`,
		})
		.from(statsMemberDaily)
		.where(
			and(
				eq(statsMemberDaily.guildId, guildId),
				eq(statsMemberDaily.userId, userId),
				gte(statsMemberDaily.day, fromDay),
			),
		)
		.get();
	return { messages: row?.messages ?? 0, voiceMinutes: row?.voiceMinutes ?? 0 };
}

export function pruneBefore(db: Db, day: string): void {
	db.transaction((tx) => {
		tx.delete(statsDaily).where(lt(statsDaily.day, day)).run();
		tx.delete(statsMemberDaily).where(lt(statsMemberDaily.day, day)).run();
	});
}
