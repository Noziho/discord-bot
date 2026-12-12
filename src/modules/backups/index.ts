import type { Module } from '../../core/module.js';
import { createBackup } from './capture.js';
import { backupCommand, backupComponents } from './commands.js';
import { getBackupConfig, setBackupConfig } from './store.js';

export const backupsModule: Module = {
	name: 'backups',
	commands: [backupCommand],
	components: [backupComponents],
	setup(ctx) {
		ctx.scheduler.on('backup:auto', async (task) => {
			const { intervalHours } = getBackupConfig(ctx.db, task.guildId);
			if (intervalHours === 0) return;
			const guild = ctx.client.guilds.cache.get(task.guildId);
			if (!guild) {
				ctx.logger.warn(
					{ guildId: task.guildId },
					'Automatic backup skipped: server not found',
				);
				return;
			}
			try {
				await createBackup(ctx, guild, true);
			} catch (err) {
				ctx.logger.warn(
					{ err, guildId: task.guildId },
					'Automatic backup failed',
				);
			}
			// Always plan the next one, even after a failure.
			const taskId = ctx.scheduler.schedule(
				'backup:auto',
				task.guildId,
				new Date(Date.now() + intervalHours * 3_600_000),
				{},
			);
			setBackupConfig(ctx.db, task.guildId, { taskId });
		});
	},
};
