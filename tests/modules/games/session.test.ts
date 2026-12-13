import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	createSession,
	endSession,
	getSession,
	isBusy,
	resetSessions,
	type Session,
	touch,
} from '../../../src/modules/games/session.js';

const input = (players: string[]) => ({
	kind: 'rps' as const,
	players,
	state: {},
	channelId: 'c1',
});

function make(players: string[], onExpire = vi.fn(async () => {})) {
	const s = createSession(input(players), onExpire);
	if ('busy' in s) {
		throw new Error('busy');
	}
	return { s: s as Session, onExpire };
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	resetSessions();
	vi.useRealTimers();
});

describe('sessions', () => {
	it('finds a created session and marks its players busy', () => {
		const { s } = make(['a', 'b']);
		expect(getSession(s.id)).toBe(s);
		expect(isBusy('a')).toBe(true);
		expect(isBusy('b')).toBe(true);
		expect(isBusy('c')).toBe(false);
	});

	it('refuses a player who is already busy', () => {
		make(['a', 'b']);
		expect(
			createSession(
				input(['c', 'b']),
				vi.fn(async () => {}),
			),
		).toEqual({ busy: 'b' });
		expect(isBusy('c')).toBe(false);
	});

	it('generates unique 8-char hex ids', () => {
		const ids = new Set<string>();
		for (let i = 0; i < 50; i++) {
			const { s } = make([`p${i}`]);
			expect(s.id).toMatch(/^[0-9a-f]{8}$/);
			ids.add(s.id);
		}
		expect(ids.size).toBe(50);
	});

	it('expires after 120000 ms of inactivity', () => {
		const { s, onExpire } = make(['a']);
		vi.advanceTimersByTime(119_999);
		expect(getSession(s.id)).toBeDefined();
		vi.advanceTimersByTime(1);
		expect(onExpire).toHaveBeenCalledTimes(1);
		expect(getSession(s.id)).toBeUndefined();
		expect(isBusy('a')).toBe(false);
	});

	it('touch pushes expiration back', () => {
		const { s, onExpire } = make(['a']);
		vi.advanceTimersByTime(100_000);
		touch(s.id);
		vi.advanceTimersByTime(119_999);
		expect(onExpire).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(onExpire).toHaveBeenCalledTimes(1);
	});

	it('endSession frees players and cancels the timer', () => {
		const { s, onExpire } = make(['a']);
		endSession(s.id);
		endSession('unknown');
		expect(isBusy('a')).toBe(false);
		vi.advanceTimersByTime(300_000);
		expect(onExpire).not.toHaveBeenCalled();
	});

	it('frees players even if onExpire rejects', async () => {
		const { s, onExpire } = make(
			['a'],
			vi.fn(async () => Promise.reject(new Error('boom'))),
		);
		vi.advanceTimersByTime(120_000);
		await vi.advanceTimersByTimeAsync(0);
		expect(onExpire).toHaveBeenCalledTimes(1);
		expect(getSession(s.id)).toBeUndefined();
		expect(isBusy('a')).toBe(false);
	});
});
