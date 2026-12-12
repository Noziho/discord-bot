import type { Logger } from 'pino';

export type ShutdownDeps = {
	logger: Logger;
	/** Steps run in order; a failing step is logged and the next one still runs. */
	steps: { name: string; run: () => unknown }[];
	exit: (code: number) => void;
	/** After this delay the process exits with code 1 even if a step hangs. */
	forceAfterMs?: number;
};

/**
 * Returns a function that shuts the bot down once: every step runs in order,
 * then the process exits. Later calls (a second Ctrl+C) are ignored.
 */
export function createShutdown(
	deps: ShutdownDeps,
): (signal: string) => Promise<void> {
	let started = false;
	return async (signal) => {
		if (started) return;
		started = true;
		deps.logger.info({ signal }, 'Shutting down');
		const force = setTimeout(() => {
			deps.logger.error('Shutdown took too long, forcing exit');
			deps.exit(1);
		}, deps.forceAfterMs ?? 10_000);
		force.unref?.();
		for (const step of deps.steps) {
			try {
				await step.run();
			} catch (err) {
				deps.logger.warn({ err, step: step.name }, 'Shutdown step failed');
			}
		}
		clearTimeout(force);
		deps.logger.info('Shutdown complete');
		deps.exit(0);
	};
}
