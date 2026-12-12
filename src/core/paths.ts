import path from 'node:path';

/** Directory holding the database, also used for bot-owned files. */
export function dataDir(
	env: Record<string, string | undefined> = process.env,
): string {
	return path.dirname(env.DATABASE_PATH || './data/bot.db');
}
