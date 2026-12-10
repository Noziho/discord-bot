import { z } from 'zod';

const LOG_LEVELS = [
	'fatal',
	'error',
	'warn',
	'info',
	'debug',
	'trace',
] as const;

// Une chaîne vide est traitée comme une variable absente.
const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value);

const envSchema = z.object({
	DISCORD_TOKEN: z.preprocess(emptyToUndefined, z.string()),
	CLIENT_ID: z.preprocess(emptyToUndefined, z.string()),
	DEV_GUILD_ID: z.preprocess(emptyToUndefined, z.string().optional()),
	DATABASE_PATH: z.preprocess(
		emptyToUndefined,
		z.string().default('./data/bot.db'),
	),
	LOG_LEVEL: z.preprocess(emptyToUndefined, z.enum(LOG_LEVELS).default('info')),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(
	source: Record<string, string | undefined> = process.env,
): Env {
	const result = envSchema.safeParse(source);
	if (!result.success) {
		const details = result.error.issues
			.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
			.join('; ');
		throw new Error(`Variables d'environnement invalides : ${details}`);
	}
	return result.data;
}
