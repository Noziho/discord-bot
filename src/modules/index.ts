import type { Module } from '../core/module.js';
import { applicationsModule } from './applications/index.js';
import { automationsModule } from './automations/index.js';
import { automodModule } from './automod/index.js';
import { autoresponderModule } from './autoresponder/index.js';
import { backupsModule } from './backups/index.js';
import { configModule } from './config/index.js';
import { embedsModule } from './embeds/index.js';
import { gamesModule } from './games/index.js';
import { giveawaysModule } from './giveaways/index.js';
import { levelsModule } from './levels/index.js';
import { logsModule } from './logs/index.js';
import { moderationModule } from './moderation/index.js';
import { protectionModule } from './protection/index.js';
import { reportModule } from './report/index.js';
import { rolesModule } from './roles/index.js';
import { statsModule } from './stats/index.js';
import { ticketsModule } from './tickets/index.js';
import { utilityModule } from './utility/index.js';
import { voiceModule } from './voice/index.js';
import { welcomeModule } from './welcome/index.js';

// Feature modules are registered here.
export const allModules: Module[] = [
	configModule,
	moderationModule,
	logsModule,
	reportModule,
	utilityModule,
	embedsModule,
	welcomeModule,
	rolesModule,
	levelsModule,
	ticketsModule,
	applicationsModule,
	giveawaysModule,
	automodModule,
	protectionModule,
	backupsModule,
	voiceModule,
	autoresponderModule,
	automationsModule,
	statsModule,
	gamesModule,
];
