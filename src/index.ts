import 'dotenv/config';
import { createClient } from './core/client.js';
import { logger } from './core/logger.js';
import type { BotContext } from './core/module.js';
import { createRegistry } from './core/registry.js';
import { createScheduler } from './core/scheduler.js';
import { createShutdown } from './core/shutdown.js';
import { createDb } from './db/index.js';
import { loadEnv } from './env.js';
import { allModules } from './modules/index.js';

process.on('unhandledRejection', (err) => {
	logger.error({ err }, 'Unhandled promise rejection');
});
process.on('uncaughtException', (err) => {
	logger.error({ err }, 'Uncaught exception');
});

let shuttingDown = false;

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
	registry.setup(ctx);

	client.once('clientReady', (readyClient) => {
		scheduler.start();
		logger.info(`Logged in as ${readyClient.user.tag}`);
	});

	const shutdown = createShutdown({
		logger,
		steps: [
			{ name: 'scheduler', run: () => scheduler.stop() },
			{ name: 'discord', run: () => client.destroy() },
			{ name: 'database', run: () => db.$client.close() },
		],
		exit: (code) => process.exit(code),
	});
	for (const signal of ['SIGINT', 'SIGTERM'] as const) {
		process.on(signal, () => {
			shuttingDown = true;
			void shutdown(signal);
		});
	}

	await client.login(env.DISCORD_TOKEN);
} catch (err) {
	// Ctrl+C during login: the shutdown already in progress exits the process.
	if (!shuttingDown) {
		logger.fatal({ err }, 'Startup failed');
		process.exit(1);
	}
}
