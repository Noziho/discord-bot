import type { Guild } from 'discord.js';
import type { BotContext, Module } from '../../core/module.js';
import { createBackup } from './capture.js';
import { backupCommand, backupComponents } from './commands.js';
import { getBackupConfig, setBackupConfig } from './store.js';

export async function runAutoBackup(
	ctx: BotContext,
	task: { id: number; guildId: string },
	create: (
		ctx: BotContext,
		guild: Guild,
		auto: boolean,
	) => Promise<unknown> = createBackup,
): Promise<void> {
	if (getBackupConfig(ctx.db, task.guildId).intervalHours === 0) return;
	const guild = ctx.client.guilds.cache.get(task.guildId);
	if (!guild) {
		ctx.logger.warn(
			{ guildId: task.guildId },
			'Automatic backup skipped: server not found',
		);
		setBackupConfig(ctx.db, task.guildId, { taskId: null });
		return;
	}
	try {
		await create(ctx, guild, true);
	} catch (err) {
		ctx.logger.warn({ err, guildId: task.guildId }, 'Automatic backup failed');
	}
	// Re-read: /backup schedule may have run meanwhile and owns the chain now.
	const cfg = getBackupConfig(ctx.db, task.guildId);
	if (cfg.taskId !== task.id || cfg.intervalHours === 0) return;
	const taskId = ctx.scheduler.schedule(
		'backup:auto',
		task.guildId,
		new Date(Date.now() + cfg.intervalHours * 3_600_000),
		{},
	);
	setBackupConfig(ctx.db, task.guildId, { taskId });
}

export const backupsModule: Module = {
	name: 'backups',
	commands: [backupCommand],
	components: [backupComponents],
	setup(ctx) {
		ctx.scheduler.on('backup:auto', (task) => runAutoBackup(ctx, task));
	},
};
