import { eq } from 'drizzle-orm';
import { UserError } from '../../core/errors.js';
import type { Db } from '../../db/index.js';
import { protectionConfig, type RaidAction } from '../../db/schema.js';

export type { RaidAction };

export const MAX_TRUSTED = 25;

export type ProtectionSettings = {
	antiraidEnabled: boolean;
	raidAction: RaidAction;
	minAccountAgeDays: number;
	antinukeEnabled: boolean;
	botblockEnabled: boolean;
	trustedIds: string[];
};

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

function parseList(raw: string | undefined): string[] {
	if (!raw) return [];
	try {
		const v: unknown = JSON.parse(raw);
		return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
	} catch {
		return [];
	}
}

export function getProtection(db: Db, guildId: string): ProtectionSettings {
	const row = db
		.select()
		.from(protectionConfig)
		.where(eq(protectionConfig.guildId, guildId))
		.get();
	return {
		antiraidEnabled: row?.antiraidEnabled ?? false,
		raidAction: row?.raidAction ?? 'timeout',
		minAccountAgeDays: row?.minAccountAgeDays ?? 0,
		antinukeEnabled: row?.antinukeEnabled ?? false,
		botblockEnabled: row?.botblockEnabled ?? false,
		trustedIds: parseList(row?.trustedIds),
	};
}

export function updateProtection(
	db: Db,
	guildId: string,
	patch: Partial<Omit<ProtectionSettings, 'trustedIds'>>,
): ProtectionSettings {
	// An empty `set` is invalid SQL, so only upsert when there is something to write.
	if (Object.keys(patch).length > 0) {
		db.insert(protectionConfig)
			.values({ guildId, ...patch })
			.onConflictDoUpdate({ target: protectionConfig.guildId, set: patch })
			.run();
	}
	return getProtection(db, guildId);
}

// Read-modify-write of the trusted list inside a transaction.
function editTrusted(
	db: Db,
	guildId: string,
	edit: (list: string[]) => { list: string[]; result: boolean },
): boolean {
	return db.transaction((tx: Tx) => {
		const row = tx
			.select()
			.from(protectionConfig)
			.where(eq(protectionConfig.guildId, guildId))
			.get();
		const { list, result } = edit(parseList(row?.trustedIds));
		const json = JSON.stringify(list);
		tx.insert(protectionConfig)
			.values({ guildId, trustedIds: json })
			.onConflictDoUpdate({
				target: protectionConfig.guildId,
				set: { trustedIds: json },
			})
			.run();
		return result;
	});
}

export function addTrusted(db: Db, guildId: string, userId: string): boolean {
	return editTrusted(db, guildId, (list) => {
		if (list.includes(userId)) return { list, result: false };
		if (list.length >= MAX_TRUSTED) {
			throw new UserError(`You can trust at most ${MAX_TRUSTED} members.`);
		}
		return { list: [...list, userId], result: true };
	});
}

export function removeTrusted(
	db: Db,
	guildId: string,
	userId: string,
): boolean {
	return editTrusted(db, guildId, (list) => ({
		list: list.filter((x) => x !== userId),
		result: list.includes(userId),
	}));
}
