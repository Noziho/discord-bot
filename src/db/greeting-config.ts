import { eq } from 'drizzle-orm';
import { UserError } from '../core/errors.js';
import type { Db } from './index.js';
import { greetingConfig } from './schema.js';

export const DEFAULT_MESSAGES = {
	welcome: 'Welcome {user} to **{server}**!',
	goodbye: '**{username}** has left {server}.',
	boost: 'Thank you {user} for boosting **{server}**!',
};

export const MAX_AUTOROLES = 10;

export type GreetingConfig = {
	guildId: string;
	welcomeChannelId: string | null;
	welcomeMessage: string;
	welcomeBackground: string | null;
	welcomeDm: string | null;
	welcomeImage: boolean;
	goodbyeChannelId: string | null;
	goodbyeMessage: string;
	goodbyeBackground: string | null;
	goodbyeImage: boolean;
	boostChannelId: string | null;
	boostMessage: string;
	autoroleIds: string[];
};

/** Nullable message fields accept null to reset to the default. */
type GreetingConfigPatch = Partial<
	Omit<
		GreetingConfig,
		| 'guildId'
		| 'autoroleIds'
		| 'welcomeMessage'
		| 'goodbyeMessage'
		| 'boostMessage'
	> & {
		welcomeMessage: string | null;
		goodbyeMessage: string | null;
		boostMessage: string | null;
	}
>;

function parseIds(raw: string | undefined): string[] {
	if (!raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed)
			? parsed.filter((x): x is string => typeof x === 'string')
			: [];
	} catch {
		return [];
	}
}

export function getGreetingConfig(db: Db, guildId: string): GreetingConfig {
	const row = db
		.select()
		.from(greetingConfig)
		.where(eq(greetingConfig.guildId, guildId))
		.get();
	return {
		guildId,
		welcomeChannelId: row?.welcomeChannelId ?? null,
		welcomeMessage: row?.welcomeMessage ?? DEFAULT_MESSAGES.welcome,
		welcomeBackground: row?.welcomeBackground ?? null,
		welcomeDm: row?.welcomeDm ?? null,
		welcomeImage: row?.welcomeImage ?? true,
		goodbyeChannelId: row?.goodbyeChannelId ?? null,
		goodbyeMessage: row?.goodbyeMessage ?? DEFAULT_MESSAGES.goodbye,
		goodbyeBackground: row?.goodbyeBackground ?? null,
		goodbyeImage: row?.goodbyeImage ?? true,
		boostChannelId: row?.boostChannelId ?? null,
		boostMessage: row?.boostMessage ?? DEFAULT_MESSAGES.boost,
		autoroleIds: parseIds(row?.autoroleIds),
	};
}

export function updateGreetingConfig(
	db: Db,
	guildId: string,
	patch: GreetingConfigPatch,
): void {
	const values: Partial<typeof greetingConfig.$inferInsert> = {
		updatedAt: new Date(),
	};
	for (const key of [
		'welcomeChannelId',
		'welcomeMessage',
		'welcomeBackground',
		'welcomeDm',
		'welcomeImage',
		'goodbyeChannelId',
		'goodbyeMessage',
		'goodbyeBackground',
		'goodbyeImage',
		'boostChannelId',
		'boostMessage',
	] as const) {
		if (patch[key] !== undefined) {
			(values as Record<string, unknown>)[key] = patch[key];
		}
	}
	db.insert(greetingConfig)
		.values({ guildId, ...values })
		.onConflictDoUpdate({ target: greetingConfig.guildId, set: values })
		.run();
}

function setAutoroles(db: Db, guildId: string, ids: string[]): void {
	const values = { autoroleIds: JSON.stringify(ids), updatedAt: new Date() };
	db.insert(greetingConfig)
		.values({ guildId, ...values })
		.onConflictDoUpdate({ target: greetingConfig.guildId, set: values })
		.run();
}

export function addAutorole(db: Db, guildId: string, roleId: string): void {
	const { autoroleIds } = getGreetingConfig(db, guildId);
	if (autoroleIds.includes(roleId)) return;
	if (autoroleIds.length >= MAX_AUTOROLES) {
		throw new UserError(`You can have at most ${MAX_AUTOROLES} auto roles.`);
	}
	setAutoroles(db, guildId, [...autoroleIds, roleId]);
}

export function removeAutorole(
	db: Db,
	guildId: string,
	roleId: string,
): boolean {
	const { autoroleIds } = getGreetingConfig(db, guildId);
	if (!autoroleIds.includes(roleId)) return false;
	setAutoroles(
		db,
		guildId,
		autoroleIds.filter((id) => id !== roleId),
	);
	return true;
}
