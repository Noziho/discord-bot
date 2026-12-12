import type { Logger } from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createShutdown } from '../../src/core/shutdown.js';

function makeLogger() {
	const spy = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
	return { spy, logger: spy as unknown as Logger };
}

afterEach(() => {
	vi.useRealTimers();
});

describe('createShutdown', () => {
	it('runs every step in order, then exits with 0', async () => {
		vi.useFakeTimers();
		const { logger } = makeLogger();
		const order: string[] = [];
		const exit = vi.fn();
		const shutdown = createShutdown({
			logger,
			exit,
			steps: [
				{ name: 'a', run: async () => void order.push('a') },
				{ name: 'b', run: () => void order.push('b') },
			],
		});
		await shutdown('SIGINT');
		expect(order).toEqual(['a', 'b']);
		expect(exit).toHaveBeenCalledWith(0);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('a failing step is logged and the next steps still run', async () => {
		const { logger, spy } = makeLogger();
		const exit = vi.fn();
		const last = vi.fn();
		const shutdown = createShutdown({
			logger,
			exit,
			steps: [
				{
					name: 'broken',
					run: () => {
						throw new Error('boom');
					},
				},
				{ name: 'last', run: last },
			],
		});
		await shutdown('SIGTERM');
		expect(spy.warn).toHaveBeenCalledWith(
			expect.objectContaining({ step: 'broken' }),
			'Shutdown step failed',
		);
		expect(last).toHaveBeenCalledTimes(1);
		expect(exit).toHaveBeenCalledWith(0);
	});

	it('ignores a second signal', async () => {
		const { logger } = makeLogger();
		const exit = vi.fn();
		const step = vi.fn();
		const shutdown = createShutdown({
			logger,
			exit,
			steps: [{ name: 's', run: step }],
		});
		await Promise.all([shutdown('SIGINT'), shutdown('SIGINT')]);
		expect(step).toHaveBeenCalledTimes(1);
		expect(exit).toHaveBeenCalledTimes(1);
	});

	it('forces exit with 1 when a step hangs', async () => {
		vi.useFakeTimers();
		const { logger } = makeLogger();
		const exit = vi.fn();
		const shutdown = createShutdown({
			logger,
			exit,
			forceAfterMs: 500,
			steps: [{ name: 'hang', run: () => new Promise(() => {}) }],
		});
		void shutdown('SIGINT');
		await vi.advanceTimersByTimeAsync(500);
		expect(exit).toHaveBeenCalledTimes(1);
		expect(exit).toHaveBeenCalledWith(1);
	});
});
