import { and, desc, eq, notInArray } from 'drizzle-orm';
import type { Db } from '../../db/index.js';
import { backup, backupConfig } from '../../db/schema.js';

export const MAX_BACKUPS = 30;

export type BackupRow = typeof backup.$inferSelect;

export type SaveBackupInput = {
	guildId: string;
	auto: boolean;
	data: string;
	roleCount: number;
	channelCount: number;
	emojiCount: number;
	stickerCount: number;
	missingAssets: number;
};

// Newest first; id breaks ties between rows created in the same second.
const newestFirst = [desc(backup.createdAt), desc(backup.id)];

export function saveBackup(
	db: Db,
	input: SaveBackupInput,
): { saved: BackupRow; pruned: BackupRow[] } {
	return db.transaction((tx) => {
		const saved = tx.insert(backup).values(input).returning().get();
		const keep = tx
			.select({ id: backup.id })
			.from(backup)
			.where(eq(backup.guildId, input.guildId))
			.orderBy(...newestFirst)
			.limit(MAX_BACKUPS)
			.all()
			.map((r) => r.id);
		const pruned = tx
			.delete(backup)
			.where(
				and(eq(backup.guildId, input.guildId), notInArray(backup.id, keep)),
			)
			.returning()
			.all();
		return { saved, pruned };
	});
}

export function listBackups(db: Db, guildId: string): BackupRow[] {
	return db
		.select()
		.from(backup)
		.where(eq(backup.guildId, guildId))
		.orderBy(...newestFirst)
		.all();
}

export type BackupSummaryRow = Omit<BackupRow, 'data'>;

/** Like listBackups without the (large) data column. */
export function listBackupSummaries(
	db: Db,
	guildId: string,
): BackupSummaryRow[] {
	return db
		.select({
			id: backup.id,
			guildId: backup.guildId,
			createdAt: backup.createdAt,
			auto: backup.auto,
			roleCount: backup.roleCount,
			channelCount: backup.channelCount,
			emojiCount: backup.emojiCount,
			stickerCount: backup.stickerCount,
			missingAssets: backup.missingAssets,
		})
		.from(backup)
		.where(eq(backup.guildId, guildId))
		.orderBy(...newestFirst)
		.all();
}

export function getBackup(
	db: Db,
	guildId: string,
	id: number,
): BackupRow | null {
	return (
		db
			.select()
			.from(backup)
			.where(and(eq(backup.guildId, guildId), eq(backup.id, id)))
			.get() ?? null
	);
}

export function deleteBackup(
	db: Db,
	guildId: string,
	id: number,
): BackupRow | null {
	return (
		db
			.delete(backup)
			.where(and(eq(backup.guildId, guildId), eq(backup.id, id)))
			.returning()
			.get() ?? null
	);
}

export type BackupConfig = { intervalHours: number; taskId: number | null };

export function getBackupConfig(db: Db, guildId: string): BackupConfig {
	const row = db
		.select()
		.from(backupConfig)
		.where(eq(backupConfig.guildId, guildId))
		.get();
	return {
		intervalHours: row?.intervalHours ?? 0,
		taskId: row?.taskId ?? null,
	};
}

export function setBackupConfig(
	db: Db,
	guildId: string,
	patch: Partial<BackupConfig>,
): void {
	// An empty `set` is invalid SQL, so only upsert when there is something to write.
	if (Object.keys(patch).length === 0) return;
	db.insert(backupConfig)
		.values({ guildId, ...patch })
		.onConflictDoUpdate({ target: backupConfig.guildId, set: patch })
		.run();
}
