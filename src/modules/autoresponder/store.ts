import { and, count, eq } from 'drizzle-orm';
import { UserError } from '../../core/errors.js';
import type { Db } from '../../db/index.js';
import { autoresponse } from '../../db/schema.js';
import type { AutoresponseMode } from './rules.js';

export const MAX_AUTORESPONSES = 50;

export type AutoresponseRow = typeof autoresponse.$inferSelect;

export function addAutoresponse(
	db: Db,
	input: {
		guildId: string;
		trigger: string;
		mode: AutoresponseMode;
		response: string | null;
		reaction: string | null;
	},
): number {
	return db.transaction((tx) => {
		const n =
			tx
				.select({ n: count() })
				.from(autoresponse)
				.where(eq(autoresponse.guildId, input.guildId))
				.get()?.n ?? 0;
		if (n >= MAX_AUTORESPONSES) {
			throw new UserError(
				`You can have at most ${MAX_AUTORESPONSES} auto-responses.`,
			);
		}
		return tx
			.insert(autoresponse)
			.values(input)
			.returning({ id: autoresponse.id })
			.get().id;
	});
}

export function listAutoresponses(db: Db, guildId: string): AutoresponseRow[] {
	return db
		.select()
		.from(autoresponse)
		.where(eq(autoresponse.guildId, guildId))
		.orderBy(autoresponse.id)
		.all();
}

export function removeAutoresponse(
	db: Db,
	guildId: string,
	id: number,
): boolean {
	return (
		db
			.delete(autoresponse)
			.where(and(eq(autoresponse.guildId, guildId), eq(autoresponse.id, id)))
			.run().changes > 0
	);
}
