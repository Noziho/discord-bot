import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Logger } from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createScheduler } from '../../src/core/scheduler.js';
import { createDb, type Db } from '../../src/db/index.js';
import { scheduledTask } from '../../src/db/schema.js';

function makeLogger() {
	const spy = {
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
		debug: vi.fn(),
	};
	return { spy, logger: spy as unknown as Logger };
}

const T0 = new Date('2026-01-01T00:00:00Z');
const at = (s: number) => new Date(T0.getTime() + s * 1000);

let db: Db;

beforeEach(() => {
	db = createDb(':memory:');
});

afterEach(() => {
	vi.useRealTimers();
});

describe('scheduler', () => {
	it('runs a due task once and never again', async () => {
		const { logger } = makeLogger();
		const s = createScheduler(db, logger);
		const handler = vi.fn().mockResolvedValue(undefined);
		s.on('t', handler);
		const id = s.schedule('t', 'g1', at(-10), { a: 1 });
		await s.tick(T0);
		await s.tick(at(100));
		expect(handler).toHaveBeenCalledTimes(1);
		expect(handler).toHaveBeenCalledWith({
			id,
			guildId: 'g1',
			payload: { a: 1 },
		});
	});

	it('ignores a future task', async () => {
		const { logger } = makeLogger();
		const s = createScheduler(db, logger);
		const handler = vi.fn().mockResolvedValue(undefined);
		s.on('t', handler);
		s.schedule('t', 'g1', at(60), {});
		await s.tick(T0);
		expect(handler).not.toHaveBeenCalled();
		await s.tick(at(60));
		expect(handler).toHaveBeenCalledTimes(1);
	});

	it('cancel prevents execution', async () => {
		const { logger } = makeLogger();
		const s = createScheduler(db, logger);
		const handler = vi.fn().mockResolvedValue(undefined);
		s.on('t', handler);
		const id = s.schedule('t', 'g1', at(-1), {});
		s.cancel(id);
		await s.tick(T0);
		expect(handler).not.toHaveBeenCalled();
	});

	it('a throwing handler does not block the others and the task is marked done', async () => {
		const { logger, spy } = makeLogger();
		const s = createScheduler(db, logger);
		const bad = vi.fn().mockRejectedValue(new Error('boom'));
		const good = vi.fn().mockResolvedValue(undefined);
		s.on('bad', bad);
		s.on('good', good);
		s.schedule('bad', 'g1', at(-2), {});
		s.schedule('good', 'g1', at(-1), {});
		await s.tick(T0);
		await s.tick(at(10));
		expect(bad).toHaveBeenCalledTimes(1);
		expect(good).toHaveBeenCalledTimes(1);
		expect(spy.error).toHaveBeenCalled();
	});

	it('task without handler: left in place, warned once', async () => {
		const { logger, spy } = makeLogger();
		const s = createScheduler(db, logger);
		s.schedule('orphan', 'g1', at(-1), {});
		await s.tick(T0);
		await s.tick(at(5));
		expect(spy.warn).toHaveBeenCalledTimes(1);
		const handler = vi.fn().mockResolvedValue(undefined);
		s.on('orphan', handler);
		await s.tick(at(10));
		expect(handler).toHaveBeenCalledTimes(1);
	});

	it('never runs two ticks in parallel', async () => {
		const { logger } = makeLogger();
		const s = createScheduler(db, logger);
		let release: () => void = () => {};
		const handler = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					release = resolve;
				}),
		);
		s.on('t', handler);
		s.schedule('t', 'g1', at(-1), {});
		const first = s.tick(T0);
		await s.tick(T0);
		expect(handler).toHaveBeenCalledTimes(1);
		release();
		await first;
	});

	it('calling start twice creates a single interval', async () => {
		vi.useFakeTimers();
		const { logger } = makeLogger();
		const s = createScheduler(db, logger);
		const handler = vi.fn().mockResolvedValue(undefined);
		s.on('t', handler);
		s.schedule('t', 'g1', new Date(Date.now() - 1000), {});
		s.start(1000);
		s.start(1000);
		await vi.advanceTimersByTimeAsync(1000);
		await s.stop();
		expect(handler).toHaveBeenCalledTimes(1);
		s.schedule('t', 'g1', new Date(Date.now() - 1000), {});
		await vi.advanceTimersByTimeAsync(5000);
		expect(handler).toHaveBeenCalledTimes(1);
	});

	it('abandons a handler that never finishes and runs the next task', async () => {
		vi.useFakeTimers();
		const { logger, spy } = makeLogger();
		const s = createScheduler(db, logger, { taskTimeoutMs: 1000 });
		const stuck = vi.fn(() => new Promise<void>(() => {}));
		const next = vi.fn().mockResolvedValue(undefined);
		s.on('stuck', stuck);
		s.on('next', next);
		s.schedule('stuck', 'g1', at(-2), {});
		s.schedule('next', 'g1', at(-1), {});
		const run = s.tick(T0);
		await vi.advanceTimersByTimeAsync(1000);
		await run;
		expect(next).toHaveBeenCalledTimes(1);
		expect(spy.error).toHaveBeenCalledWith(
			expect.objectContaining({ type: 'stuck', timeoutMs: 1000 }),
			'Scheduled task timed out and was abandoned',
		);
		await s.tick(at(10));
		expect(stuck).toHaveBeenCalledTimes(1);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('a handler that throws synchronously is logged and marked done', async () => {
		const { logger, spy } = makeLogger();
		const s = createScheduler(db, logger);
		const bad = vi.fn(() => {
			throw new Error('sync');
		});
		s.on('t', bad);
		s.schedule('t', 'g1', at(-1), {});
		await s.tick(T0);
		await s.tick(at(10));
		expect(bad).toHaveBeenCalledTimes(1);
		expect(spy.error).toHaveBeenCalledWith(
			expect.objectContaining({ type: 't' }),
			'Scheduled task handler failed',
		);
	});

	it('stop gives up waiting for a stuck task after the grace period', async () => {
		vi.useFakeTimers();
		const { logger, spy } = makeLogger();
		const s = createScheduler(db, logger, { stopGraceMs: 2000 });
		s.on('t', () => new Promise<void>(() => {}));
		s.schedule('t', 'g1', at(-1), {});
		void s.tick(T0);
		let stopped = false;
		void s.stop().then(() => {
			stopped = true;
		});
		await vi.advanceTimersByTimeAsync(1999);
		expect(stopped).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		expect(stopped).toBe(true);
		expect(spy.warn).toHaveBeenCalledWith(
			{ graceMs: 2000 },
			'Scheduler stopped while a task was still running',
		);
	});

	it('can be started again after stop', async () => {
		vi.useFakeTimers();
		const { logger } = makeLogger();
		const s = createScheduler(db, logger);
		const handler = vi.fn().mockResolvedValue(undefined);
		s.on('t', handler);
		s.start(1000);
		await s.stop();
		s.schedule('t', 'g1', new Date(Date.now() - 1000), {});
		s.start(1000);
		await vi.advanceTimersByTimeAsync(1000);
		await s.stop();
		expect(handler).toHaveBeenCalledTimes(1);
	});

	it('a timed-out handler that rejects later causes no unhandled rejection', async () => {
		vi.useFakeTimers();
		const { logger } = makeLogger();
		const s = createScheduler(db, logger, { taskTimeoutMs: 1000 });
		s.on(
			't',
			() =>
				new Promise<void>((_, reject) => {
					setTimeout(() => reject(new Error('late')), 5000);
				}),
		);
		s.schedule('t', 'g1', at(-1), {});
		const run = s.tick(T0);
		await vi.advanceTimersByTimeAsync(1000);
		await run;
		await vi.advanceTimersByTimeAsync(5000);
	});

	it('removes finished tasks older than the retention, keeps the rest', async () => {
		const { logger } = makeLogger();
		const s = createScheduler(db, logger, {
			retentionMs: 60_000,
			pruneEveryMs: 0,
		});
		s.on('t', vi.fn().mockResolvedValue(undefined));
		const old = s.schedule('t', 'g1', at(-120), {});
		const recent = s.schedule('t', 'g1', at(-30), {});
		const pendingOld = s.schedule('none', 'g1', at(-120), {});
		await s.tick(T0);
		await s.tick(T0);
		const ids = db
			.select({ id: scheduledTask.id })
			.from(scheduledTask)
			.all()
			.map((r) => r.id);
		expect(ids).not.toContain(old);
		expect(ids).toContain(recent);
		expect(ids).toContain(pendingOld);
	});

	it('cleans up at most once per pruneEveryMs', async () => {
		const { logger } = makeLogger();
		const s = createScheduler(db, logger, {
			retentionMs: 0,
			pruneEveryMs: 60_000,
		});
		s.on('t', vi.fn().mockResolvedValue(undefined));
		s.schedule('t', 'g1', at(-10), {});
		await s.tick(T0);
		await s.tick(at(1));
		expect(db.select().from(scheduledTask).all()).toHaveLength(1);
		await s.tick(at(61));
		expect(db.select().from(scheduledTask).all()).toHaveLength(0);
	});

	it('stop waits for the task in progress and prevents later ticks', async () => {
		const { logger } = makeLogger();
		const s = createScheduler(db, logger);
		let release: () => void = () => {};
		const first = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					release = resolve;
				}),
		);
		const second = vi.fn().mockResolvedValue(undefined);
		s.on('first', first);
		s.on('second', second);
		s.schedule('first', 'g1', at(-2), {});
		s.schedule('second', 'g1', at(-1), {});
		const run = s.tick(T0);
		let stopped = false;
		const stopping = s.stop().then(() => {
			stopped = true;
		});
		await Promise.resolve();
		expect(stopped).toBe(false);
		release();
		await stopping;
		await run;
		expect(stopped).toBe(true);
		expect(second).not.toHaveBeenCalled();
		await s.tick(at(10));
		expect(second).not.toHaveBeenCalled();
	});

	it('tasks survive a new createScheduler on the same database', async () => {
		const file = join(tmpdir(), `sched-${process.pid}-${Date.now()}.db`);
		const { logger } = makeLogger();
		let db1: Db | undefined;
		let db2: Db | undefined;
		try {
			db1 = createDb(file);
			createScheduler(db1, logger).schedule('t', 'g1', at(-1), { x: 'y' });
			db1.$client.close();
			db1 = undefined;

			db2 = createDb(file);
			const s2 = createScheduler(db2, logger);
			const handler = vi.fn().mockResolvedValue(undefined);
			s2.on('t', handler);
			await s2.tick(T0);
			expect(handler).toHaveBeenCalledTimes(1);
			expect(handler.mock.calls[0]?.[0]).toMatchObject({
				guildId: 'g1',
				payload: { x: 'y' },
			});
		} finally {
			db1?.$client.close();
			db2?.$client.close();
			for (const suffix of ['', '-wal', '-shm']) {
				rmSync(file + suffix, { force: true });
			}
		}
	});
});
