import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/env.js';

describe('loadEnv', () => {
	it('applies defaults', () => {
		const env = loadEnv({ DISCORD_TOKEN: 't', CLIENT_ID: '123' });
		expect(env.DATABASE_PATH).toBe('./data/bot.db');
		expect(env.LOG_LEVEL).toBe('info');
		expect(env.DEV_GUILD_ID).toBeUndefined();
	});
	it('fails naming the missing variable', () => {
		expect(() => loadEnv({ CLIENT_ID: '123' })).toThrow(/DISCORD_TOKEN/);
	});
	it('treats an empty string as missing', () => {
		expect(() => loadEnv({ DISCORD_TOKEN: '', CLIENT_ID: '1' })).toThrow(
			/DISCORD_TOKEN/,
		);
	});
});
