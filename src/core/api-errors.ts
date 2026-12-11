import { UserError } from './errors.js';

export function apiCode(err: unknown): number | string | undefined {
	const code = (err as { code?: unknown } | null)?.code;
	return typeof code === 'number' || typeof code === 'string'
		? code
		: undefined;
}

/** Maps Discord API errors to user-facing errors; rethrows unknown ones. */
export function mapApiError(err: unknown): never {
	const code = apiCode(err);
	if (code === 10003 || code === 10008 || code === 'GuildChannelUnowned') {
		throw new UserError('Message not found.');
	}
	if (code === 50083) throw new UserError('That thread is archived.');
	if (code === 50001 || code === 50013) {
		throw new UserError("I can't send messages in that channel.");
	}
	throw err;
}
