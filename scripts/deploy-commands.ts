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
		? `serveur de dev ${env.DEV_GUILD_ID}`
		: 'global (tous les serveurs)';

	await rest.put(route, { body: commands });
	console.log(`${commands.length} commande(s) déployée(s) : ${target}`);
} catch (err) {
	console.error('Échec du déploiement des commandes :', err);
	process.exit(1);
}
