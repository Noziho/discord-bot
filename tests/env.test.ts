import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/env.js';

describe('loadEnv', () => {
	it('applique les valeurs par défaut', () => {
		const env = loadEnv({ DISCORD_TOKEN: 't', CLIENT_ID: '123' });
		expect(env.DATABASE_PATH).toBe('./data/bot.db');
		expect(env.LOG_LEVEL).toBe('info');
		expect(env.DEV_GUILD_ID).toBeUndefined();
	});
	it('échoue en nommant la variable manquante', () => {
		expect(() => loadEnv({ CLIENT_ID: '123' })).toThrow(/DISCORD_TOKEN/);
	});
	it('traite une chaîne vide comme absente', () => {
		expect(() => loadEnv({ DISCORD_TOKEN: '', CLIENT_ID: '1' })).toThrow(
			/DISCORD_TOKEN/,
		);
	});
});
