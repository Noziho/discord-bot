import { and, asc, eq, lt, lte } from 'drizzle-orm';
import type { Logger } from 'pino';
import type { Db } from '../db/index.js';
import { scheduledTask } from '../db/schema.js';
import type { Scheduler } from './module.js';

type Handler = Parameters<Scheduler['on']>[1];

export type SchedulerOptions = {
	/** A handler running longer than this is abandoned and its task marked done. */
	taskTimeoutMs?: number;
	/** Finished tasks older than this (by run time) are deleted. */
	retentionMs?: number;
	/** Minimum delay between two clean-ups of finished tasks. */
	pruneEveryMs?: number;
	/** stop() waits at most this long for the task in progress. */
	stopGraceMs?: number;
};

const TIMED_OUT = Symbol('timed out');

export function createScheduler(
	db: Db,
	logger: Logger,
	options: SchedulerOptions = {},
): Scheduler {
	const taskTimeoutMs = options.taskTimeoutMs ?? 60_000;
	const retentionMs = options.retentionMs ?? 7 * 24 * 60 * 60 * 1000;
	const pruneEveryMs = options.pruneEveryMs ?? 60 * 60 * 1000;
	const stopGraceMs = options.stopGraceMs ?? 5_000;
	const handlers = new Map<string, Handler>();
	const warnedTypes = new Set<string>();
	let timer: NodeJS.Timeout | undefined;
	let current: Promise<void> | undefined;
	let stopping = false;
	let lastPrune = Number.NEGATIVE_INFINITY;

	async function runWithTimeout(
		run: Promise<void>,
	): Promise<'done' | typeof TIMED_OUT> {
		let timeout: NodeJS.Timeout | undefined;
		const timedOut = new Promise<typeof TIMED_OUT>((resolve) => {
			timeout = setTimeout(() => resolve(TIMED_OUT), taskTimeoutMs);
		});
		try {
			return await Promise.race([run.then(() => 'done' as const), timedOut]);
		} finally {
			clearTimeout(timeout);
		}
	}

	function prune(now: Date): void {
		if (now.getTime() - lastPrune < pruneEveryMs) return;
		lastPrune = now.getTime();
		try {
			const result = db
				.delete(scheduledTask)
				.where(
					and(
						eq(scheduledTask.done, true),
						lt(scheduledTask.runAt, new Date(now.getTime() - retentionMs)),
					),
				)
				.run();
			if (result.changes > 0) {
				logger.debug(
					{ removed: result.changes },
					'Removed old finished scheduled tasks',
				);
			}
		} catch (err) {
			logger.warn({ err }, 'Could not remove old scheduled tasks');
		}
	}

	function tick(now: Date = new Date()): Promise<void> {
		if (current || stopping) return Promise.resolve();
		current = runTick(now).finally(() => {
			current = undefined;
		});
		return current;
	}

	async function runTick(now: Date): Promise<void> {
		prune(now);
		const due = db
			.select()
			.from(scheduledTask)
			.where(and(eq(scheduledTask.done, false), lte(scheduledTask.runAt, now)))
			.orderBy(asc(scheduledTask.runAt), asc(scheduledTask.id))
			.all();
		for (const task of due) {
			if (stopping) break;
			const handler = handlers.get(task.type);
			if (!handler) {
				if (!warnedTypes.has(task.type)) {
					warnedTypes.add(task.type);
					logger.warn(
						{ taskId: task.id, type: task.type },
						'No handler registered for this scheduled task type',
					);
				}
				continue;
			}
			try {
				const run = Promise.resolve(
					handler({
						id: task.id,
						guildId: task.guildId,
						payload: JSON.parse(task.payload),
					}),
				);
				const outcome = await runWithTimeout(run);
				if (outcome === TIMED_OUT) {
					logger.error(
						{ taskId: task.id, type: task.type, timeoutMs: taskTimeoutMs },
						'Scheduled task timed out and was abandoned',
					);
					run.then(
						() =>
							logger.warn(
								{ taskId: task.id, type: task.type },
								'Abandoned scheduled task finished late',
							),
						(err) =>
							logger.warn(
								{ err, taskId: task.id, type: task.type },
								'Abandoned scheduled task failed late',
							),
					);
				}
			} catch (err) {
				logger.error(
					{ err, taskId: task.id, type: task.type },
					'Scheduled task handler failed',
				);
			}
			db.update(scheduledTask)
				.set({ done: true })
				.where(eq(scheduledTask.id, task.id))
				.run();
		}
	}

	return {
		schedule(type, guildId, runAt, payload) {
			const row = db
				.insert(scheduledTask)
				.values({
					type,
					guildId,
					runAt,
					payload: JSON.stringify(payload ?? null),
				})
				.returning({ id: scheduledTask.id })
				.get();
			return row.id;
		},
		cancel(id) {
			db.delete(scheduledTask).where(eq(scheduledTask.id, id)).run();
		},
		on(type, handler) {
			handlers.set(type, handler);
			warnedTypes.delete(type);
		},
		tick,
		start(intervalMs = 15_000) {
			if (timer) return;
			stopping = false;
			timer = setInterval(() => {
				tick().catch((err) => logger.error({ err }, 'Scheduler tick failed'));
			}, intervalMs);
		},
		async stop() {
			stopping = true;
			if (timer) clearInterval(timer);
			timer = undefined;
			if (!current) return;
			let grace: NodeJS.Timeout | undefined;
			const graceOver = new Promise<void>((resolve) => {
				grace = setTimeout(() => {
					logger.warn(
						{ graceMs: stopGraceMs },
						'Scheduler stopped while a task was still running',
					);
					resolve();
				}, stopGraceMs);
			});
			try {
				await Promise.race([current, graceOver]);
			} finally {
				clearTimeout(grace);
			}
		},
	};
}
