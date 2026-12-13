import { randomBytes } from 'node:crypto';
import { INACTIVITY_MS } from './rules.js';

export type GameKind = 'tictactoe' | 'connect4' | 'rps' | 'hangman' | 'guess';

export type Session<S = unknown> = {
	id: string;
	kind: GameKind;
	players: string[];
	state: S;
	channelId: string;
	messageId: string | null;
};

type Entry = {
	session: Session;
	timer: NodeJS.Timeout;
	onExpire: (s: Session) => Promise<void>;
};

const sessions = new Map<string, Entry>();
const busy = new Set<string>();

function arm(id: string): NodeJS.Timeout {
	const timer = setTimeout(() => {
		const entry = sessions.get(id);
		if (!entry) {
			return;
		}
		release(id);
		// The caller logs failures in onExpire; swallow so nothing is unhandled.
		entry.onExpire(entry.session).catch(() => {});
	}, INACTIVITY_MS);
	timer.unref();
	return timer;
}

function release(id: string): void {
	const entry = sessions.get(id);
	if (!entry) {
		return;
	}
	clearTimeout(entry.timer);
	sessions.delete(id);
	for (const p of entry.session.players) {
		busy.delete(p);
	}
}

export function createSession<S>(
	input: { kind: GameKind; players: string[]; state: S; channelId: string },
	onExpire: (s: Session<S>) => Promise<void>,
): Session<S> | { busy: string } {
	const taken = input.players.find((p) => busy.has(p));
	if (taken) {
		return { busy: taken };
	}
	let id = randomBytes(4).toString('hex');
	while (sessions.has(id)) {
		id = randomBytes(4).toString('hex');
	}
	const session: Session<S> = { id, ...input, messageId: null };
	for (const p of input.players) {
		busy.add(p);
	}
	sessions.set(id, {
		session: session as Session,
		timer: arm(id),
		onExpire: onExpire as (s: Session) => Promise<void>,
	});
	return session;
}

export function getSession(id: string): Session | undefined {
	return sessions.get(id)?.session;
}

export function touch(id: string): void {
	const entry = sessions.get(id);
	if (entry) {
		clearTimeout(entry.timer);
		entry.timer = arm(id);
	}
}

export const endSession = release;

export function isBusy(userId: string): boolean {
	return busy.has(userId);
}

/** Tests only. */
export function resetSessions(): void {
	for (const entry of sessions.values()) {
		clearTimeout(entry.timer);
	}
	sessions.clear();
	busy.clear();
}
