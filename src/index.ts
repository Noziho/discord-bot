import 'dotenv/config';
import { createClient } from './core/client.js';
import { logger } from './core/logger.js';
import type { BotContext } from './core/module.js';
import { createRegistry } from './core/registry.js';
import { createScheduler } from './core/scheduler.js';
import { createDb } from './db/index.js';
import { loadEnv } from './env.js';
import { allModules } from './modules/index.js';

process.on('unhandledRejection', (err) => {
	logger.error({ err }, 'Promesse rejetée non gérée');
});
process.on('uncaughtException', (err) => {
	logger.error({ err }, 'Exception non interceptée');
});

try {
	const env = loadEnv();
	const db = createDb(env.DATABASE_PATH);
	const scheduler = createScheduler(db, logger);
	const registry = createRegistry(allModules);
	const client = createClient();
	const ctx: BotContext = { client, db, logger, scheduler };

	client.on('interactionCreate', (interaction) => {
		void registry.handleInteraction(interaction, ctx);
	});
	registry.attachEvents(client, ctx);

	client.once('clientReady', (readyClient) => {
		scheduler.start();
		logger.info(`Connecté en tant que ${readyClient.user.tag}`);
	});

	await client.login(env.DISCORD_TOKEN);
} catch (err) {
	logger.fatal({ err }, 'Échec du démarrage');
	process.exit(1);
}
