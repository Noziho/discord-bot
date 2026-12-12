import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BotContext } from '../../../src/core/module.js';
import { createDb } from '../../../src/db/index.js';
import { removeUnusedAssets } from '../../../src/modules/backups/capture.js';
import { runAutoBackup } from '../../../src/modules/backups/index.js';
import {
	getBackupConfig,
	saveBackup,
	setBackupConfig,
} from '../../../src/modules/backups/store.js';

const warn = vi.fn();
const schedule = vi.fn(() => 99);
let ctx: BotContext;
beforeEach(() => {
	warn.mockClear();
	schedule.mockClear();
	ctx = {
		db: createDb(':memory:'),
		logger: { warn },
		scheduler: { schedule },
		client: { guilds: { cache: new Map([['g', {}]]) } },
	} as unknown as BotContext;
});

describe('runAutoBackup', () => {
	const create = vi.fn(async () => undefined);
	it('reschedules when it is still the current task', async () => {
		setBackupConfig(ctx.db, 'g', { intervalHours: 2, taskId: 5 });
		await runAutoBackup(ctx, { id: 5, guildId: 'g' }, create);
		expect(schedule).toHaveBeenCalledOnce();
		expect(getBackupConfig(ctx.db, 'g').taskId).toBe(99);
	});
	it('does not reschedule a superseded task', async () => {
		setBackupConfig(ctx.db, 'g', { intervalHours: 2, taskId: 6 });
		await runAutoBackup(ctx, { id: 5, guildId: 'g' }, create);
		expect(schedule).not.toHaveBeenCalled();
	});
	it('does not reschedule when disabled meanwhile', async () => {
		setBackupConfig(ctx.db, 'g', { intervalHours: 2, taskId: 5 });
		const disable = vi.fn(async () => {
			setBackupConfig(ctx.db, 'g', { intervalHours: 0, taskId: null });
		});
		await runAutoBackup(ctx, { id: 5, guildId: 'g' }, disable);
		expect(schedule).not.toHaveBeenCalled();
	});
});

describe('removeUnusedAssets', () => {
	let dir: string;
	const prev = process.env.DATABASE_PATH;
	beforeEach(async () => {
		dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bk-'));
		process.env.DATABASE_PATH = path.join(dir, 'bot.db');
	});
	afterEach(async () => {
		process.env.DATABASE_PATH = prev;
		await fs.rm(dir, { recursive: true, force: true });
	});
	const row = (data: string) =>
		saveBackup(ctx.db, {
			guildId: 'g',
			auto: false,
			data,
			roleCount: 0,
			channelCount: 0,
			emojiCount: 0,
			stickerCount: 0,
			missingAssets: 0,
		}).saved;

	it('does not throw on damaged rows and keeps files', async () => {
		const gdir = path.join(dir, 'backups', 'g');
		await fs.mkdir(gdir, { recursive: true });
		await fs.writeFile(path.join(gdir, 'a.png'), 'x');
		const good = row(
			JSON.stringify({
				version: 1,
				guild: { iconFile: 'a.png' },
				emojis: [],
				stickers: [],
			}),
		);
		row('not json');
		await expect(removeUnusedAssets(ctx, 'g', [good])).resolves.toBeUndefined();
		await expect(fs.access(path.join(gdir, 'a.png'))).resolves.toBeUndefined();
		expect(warn).toHaveBeenCalled();
	});
});
