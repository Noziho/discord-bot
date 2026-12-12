import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../../src/db/index.js';
import { backupConfig } from '../../../src/db/schema.js';
import {
	deleteBackup,
	getBackup,
	getBackupConfig,
	listBackups,
	MAX_BACKUPS,
	saveBackup,
	setBackupConfig,
} from '../../../src/modules/backups/store.js';

let db: Db;
beforeEach(() => {
	db = createDb(':memory:');
});

const input = (guildId: string) => ({
	guildId,
	auto: false,
	data: '{}',
	roleCount: 1,
	channelCount: 2,
	emojiCount: 3,
	stickerCount: 4,
	missingAssets: 0,
});

describe('backup store', () => {
	it('keeps the 30 newest per guild and reports the pruned rows', () => {
		saveBackup(db, input('h'));
		saveBackup(db, input('h'));
		let last = saveBackup(db, input('g'));
		for (let i = 1; i < MAX_BACKUPS + 1; i++) last = saveBackup(db, input('g'));
		expect(last.pruned.map((r) => r.guildId)).toEqual(['g']);
		expect(last.pruned.map((r) => r.id)).toEqual([3]);
		expect(listBackups(db, 'g')).toHaveLength(MAX_BACKUPS);
		expect(listBackups(db, 'h')).toHaveLength(2);
	});

	it('lists newest first and scopes get/delete to the guild', () => {
		const a = saveBackup(db, input('g')).saved;
		const b = saveBackup(db, input('g')).saved;
		expect(listBackups(db, 'g').map((r) => r.id)).toEqual([b.id, a.id]);
		expect(getBackup(db, 'h', a.id)).toBeNull();
		expect(deleteBackup(db, 'h', a.id)).toBeNull();
		expect(deleteBackup(db, 'g', a.id)?.id).toBe(a.id);
		expect(deleteBackup(db, 'g', a.id)).toBeNull();
	});

	it('returns config defaults without writing, and upserts only given fields', () => {
		expect(getBackupConfig(db, 'g')).toEqual({
			intervalHours: 0,
			taskId: null,
		});
		setBackupConfig(db, 'g', {});
		expect(db.select().from(backupConfig).all()).toHaveLength(0);
		setBackupConfig(db, 'g', { intervalHours: 24 });
		setBackupConfig(db, 'g', { taskId: 5 });
		expect(getBackupConfig(db, 'g')).toEqual({ intervalHours: 24, taskId: 5 });
	});
});
