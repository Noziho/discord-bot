import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Logger } from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createScheduler } from '../../src/core/scheduler.js';
import { createDb, type Db } from '../../src/db/index.js';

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
	it('exécute une tâche échue une fois puis plus jamais', async () => {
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

	it('ignore une tâche future', async () => {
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

	it('cancel empêche l’exécution', async () => {
		const { logger } = makeLogger();
		const s = createScheduler(db, logger);
		const handler = vi.fn().mockResolvedValue(undefined);
		s.on('t', handler);
		const id = s.schedule('t', 'g1', at(-1), {});
		s.cancel(id);
		await s.tick(T0);
		expect(handler).not.toHaveBeenCalled();
	});

	it('un handler qui lance n’empêche pas les autres et la tâche est marquée faite', async () => {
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

	it('tâche sans handler : laissée en place, avertissement une seule fois', async () => {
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

	it('ne lance pas deux ticks en parallèle', async () => {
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

	it('start deux fois ne crée qu’un intervalle', async () => {
		vi.useFakeTimers();
		const { logger } = makeLogger();
		const s = createScheduler(db, logger);
		const handler = vi.fn().mockResolvedValue(undefined);
		s.on('t', handler);
		s.schedule('t', 'g1', new Date(Date.now() - 1000), {});
		s.start(1000);
		s.start(1000);
		await vi.advanceTimersByTimeAsync(1000);
		s.stop();
		expect(handler).toHaveBeenCalledTimes(1);
		s.schedule('t', 'g1', new Date(Date.now() - 1000), {});
		await vi.advanceTimersByTimeAsync(5000);
		expect(handler).toHaveBeenCalledTimes(1);
	});

	it('les tâches survivent à un nouveau createScheduler sur la même BDD', async () => {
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
