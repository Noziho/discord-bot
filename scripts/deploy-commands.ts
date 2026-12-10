import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import { createRegistry } from '../src/core/registry.js';
import { loadEnv } from '../src/env.js';
import { allModules } from '../src/modules/index.js';

try {
	const env = loadEnv();
	const commands = createRegistry(allModules).commandsJson();
	const rest = new REST().setToken(env.DISCORD_TOKEN);

	const route = env.DEV_GUILD_ID
		? Routes.applicationGuildCommands(env.CLIENT_ID, env.DEV_GUILD_ID)
		: Routes.applicationCommands(env.CLIENT_ID);
	const target = env.DEV_GUILD_ID
		? `dev server ${env.DEV_GUILD_ID}`
		: 'global (all servers)';

	await rest.put(route, { body: commands });
	console.log(`Deployed ${commands.length} command(s) to ${target}`);
} catch (err) {
	console.error('Failed to deploy commands:', err);
	process.exit(1);
}
