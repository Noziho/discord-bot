import type { Module } from '../../core/module.js';
import { banCommand } from './commands/ban.js';
import { clearCommand } from './commands/clear.js';
import { kickCommand } from './commands/kick.js';
import { timeoutCommand } from './commands/timeout.js';
import { unbanCommand } from './commands/unban.js';
import { untimeoutCommand } from './commands/untimeout.js';
import { unwarnCommand } from './commands/unwarn.js';
import { warnCommand } from './commands/warn.js';
import { warningsCommand } from './commands/warnings.js';

export const moderationModule: Module = {
	name: 'moderation',
	commands: [
		banCommand,
		unbanCommand,
		kickCommand,
		timeoutCommand,
		untimeoutCommand,
		warnCommand,
		warningsCommand,
		unwarnCommand,
		clearCommand,
	],
};
