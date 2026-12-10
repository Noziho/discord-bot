import { and, asc, eq, lte } from 'drizzle-orm';
import type { Logger } from 'pino';
import type { Db } from '../db/index.js';
import { scheduledTask } from '../db/schema.js';
import type { Scheduler } from './module.js';

type Handler = Parameters<Scheduler['on']>[1];

export function createScheduler(db: Db, logger: Logger): Scheduler {
	const handlers = new Map<string, Handler>();
	const warnedTypes = new Set<string>();
	let timer: NodeJS.Timeout | undefined;
	let ticking = false;

	async function tick(now: Date = new Date()): Promise<void> {
		if (ticking) return;
		ticking = true;
		try {
			const due = db
				.select()
				.from(scheduledTask)
				.where(
					and(eq(scheduledTask.done, false), lte(scheduledTask.runAt, now)),
				)
				.orderBy(asc(scheduledTask.runAt), asc(scheduledTask.id))
				.all();
			for (const task of due) {
				const handler = handlers.get(task.type);
				if (!handler) {
					if (!warnedTypes.has(task.type)) {
						warnedTypes.add(task.type);
						logger.warn(
							{ taskId: task.id, type: task.type },
							'Aucun handler pour ce type de tâche planifiée',
						);
					}
					continue;
				}
				try {
					await handler({
						id: task.id,
						guildId: task.guildId,
						payload: JSON.parse(task.payload),
					});
				} catch (err) {
					logger.error(
						{ err, taskId: task.id, type: task.type },
						'Erreur dans un handler de tâche planifiée',
					);
				}
				db.update(scheduledTask)
					.set({ done: true })
					.where(eq(scheduledTask.id, task.id))
					.run();
			}
		} finally {
			ticking = false;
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
			timer = setInterval(() => {
				tick().catch((err) => logger.error({ err }, 'Erreur du planificateur'));
			}, intervalMs);
		},
		stop() {
			if (timer) clearInterval(timer);
			timer = undefined;
		},
	};
}
