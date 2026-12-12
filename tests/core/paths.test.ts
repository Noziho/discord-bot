import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dataDir } from '../../src/core/paths.js';

describe('dataDir', () => {
	it('uses the directory of DATABASE_PATH', () => {
		expect(dataDir({ DATABASE_PATH: '/x/y/bot.db' })).toBe(
			path.dirname('/x/y/bot.db'),
		);
	});
	it('defaults to ./data', () => {
		expect(dataDir({})).toBe(path.dirname('./data/bot.db'));
	});
});
