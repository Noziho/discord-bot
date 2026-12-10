import { and, desc, eq, max } from 'drizzle-orm';
import type { Db } from '../../db/index.js';
import { type ModCaseType, modCase } from '../../db/schema.js';

export type CaseType = ModCaseType;

export type ModCase = {
	id: number;
	guildId: string;
	caseNumber: number;
	type: CaseType;
	targetId: string | null;
	moderatorId: string;
	reason: string | null;
	durationSeconds: number | null;
	createdAt: Date;
	active: boolean;
};

export type CreateCaseInput = {
	guildId: string;
	type: CaseType;
	targetId: string | null;
	moderatorId: string;
	reason?: string | null;
	durationSeconds?: number | null;
};

export function createCase(db: Db, input: CreateCaseInput): ModCase {
	return db.transaction((tx) => {
		const row = tx
			.select({ max: max(modCase.caseNumber) })
			.from(modCase)
			.where(eq(modCase.guildId, input.guildId))
			.get();
		const caseNumber = (row?.max ?? 0) + 1;
		return tx
			.insert(modCase)
			.values({
				guildId: input.guildId,
				caseNumber,
				type: input.type,
				targetId: input.targetId,
				moderatorId: input.moderatorId,
				reason: input.reason ?? null,
				durationSeconds: input.durationSeconds ?? null,
			})
			.returning()
			.get();
	});
}

export function listActiveWarnings(
	db: Db,
	guildId: string,
	targetId: string,
): ModCase[] {
	return db
		.select()
		.from(modCase)
		.where(
			and(
				eq(modCase.guildId, guildId),
				eq(modCase.targetId, targetId),
				eq(modCase.type, 'warn'),
				eq(modCase.active, true),
			),
		)
		.orderBy(desc(modCase.caseNumber))
		.all();
}

export function deactivateWarning(
	db: Db,
	guildId: string,
	caseNumber: number,
): ModCase | null {
	const updated = db
		.update(modCase)
		.set({ active: false })
		.where(
			and(
				eq(modCase.guildId, guildId),
				eq(modCase.caseNumber, caseNumber),
				eq(modCase.type, 'warn'),
				eq(modCase.active, true),
			),
		)
		.returning()
		.get();
	return updated ?? null;
}

export function getCase(
	db: Db,
	guildId: string,
	caseNumber: number,
): ModCase | null {
	return (
		db
			.select()
			.from(modCase)
			.where(
				and(eq(modCase.guildId, guildId), eq(modCase.caseNumber, caseNumber)),
			)
			.get() ?? null
	);
}
