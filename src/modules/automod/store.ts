import { eq } from 'drizzle-orm';
import { UserError } from '../../core/errors.js';
import type { Db } from '../../db/index.js';
import {
	type AutomodAction,
	type AutomodFilter,
	automodConfig,
	automodFilters,
	automodRule,
} from '../../db/schema.js';

export type { AutomodAction, AutomodFilter };

export const FILTERS: readonly AutomodFilter[] = automodFilters;
export const MAX_WORDS = 100;
export const MAX_DOMAINS = 50;
export const MAX_EXEMPT = 25;

const DEFAULT_TIMEOUT_SECONDS = 600;

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type ListKey =
	| 'words'
	| 'allowedDomains'
	| 'exemptRoleIds'
	| 'exemptChannelIds';

export type AutomodSettings = {
	words: string[];
	allowedDomains: string[];
	exemptRoleIds: string[];
	exemptChannelIds: string[];
	rules: Record<
		AutomodFilter,
		{ enabled: boolean; action: AutomodAction; timeoutSeconds: number }
	>;
};

function parseList(raw: string | undefined): string[] {
	if (!raw) return [];
	try {
		const v: unknown = JSON.parse(raw);
		return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
	} catch {
		return [];
	}
}

export function getSettings(db: Db, guildId: string): AutomodSettings {
	const cfg = db
		.select()
		.from(automodConfig)
		.where(eq(automodConfig.guildId, guildId))
		.get();
	const rows = db
		.select()
		.from(automodRule)
		.where(eq(automodRule.guildId, guildId))
		.all();
	const rules = {} as AutomodSettings['rules'];
	for (const f of FILTERS) {
		const r = rows.find((x) => x.filter === f);
		rules[f] = {
			enabled: r?.enabled ?? false,
			action: r?.action ?? 'delete',
			timeoutSeconds: r?.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS,
		};
	}
	return {
		words: parseList(cfg?.words),
		allowedDomains: parseList(cfg?.allowedDomains),
		exemptRoleIds: parseList(cfg?.exemptRoleIds),
		exemptChannelIds: parseList(cfg?.exemptChannelIds),
		rules,
	};
}

export function setEnabled(
	db: Db,
	guildId: string,
	filter: AutomodFilter,
	enabled: boolean,
): void {
	db.insert(automodRule)
		.values({ guildId, filter, enabled })
		.onConflictDoUpdate({
			target: [automodRule.guildId, automodRule.filter],
			set: { enabled },
		})
		.run();
}

export function setAction(
	db: Db,
	guildId: string,
	filter: AutomodFilter,
	action: AutomodAction,
	timeoutSeconds?: number,
): void {
	const set =
		timeoutSeconds === undefined ? { action } : { action, timeoutSeconds };
	db.insert(automodRule)
		.values({ guildId, filter, ...set })
		.onConflictDoUpdate({
			target: [automodRule.guildId, automodRule.filter],
			set,
		})
		.run();
}

// Read-modify-write of one JSON list column inside a transaction.
function editList<T>(
	db: Db,
	guildId: string,
	key: ListKey,
	edit: (list: string[]) => { list: string[]; result: T },
): T {
	return db.transaction((tx: Tx) => {
		const row = tx
			.select()
			.from(automodConfig)
			.where(eq(automodConfig.guildId, guildId))
			.get();
		const { list, result } = edit(parseList(row?.[key]));
		const json = JSON.stringify(list);
		tx.insert(automodConfig)
			.values({ guildId, [key]: json })
			.onConflictDoUpdate({
				target: automodConfig.guildId,
				set: { [key]: json },
			})
			.run();
		return result;
	});
}

export function addWords(
	db: Db,
	guildId: string,
	words: string[],
): { added: string[]; total: number } {
	return editList(db, guildId, 'words', (list) => {
		const added: string[] = [];
		for (const w of words.map((x) => x.toLowerCase())) {
			if (!list.includes(w) && !added.includes(w)) added.push(w);
		}
		if (list.length + added.length > MAX_WORDS) {
			throw new UserError(`You can have at most ${MAX_WORDS} banned words.`);
		}
		const next = [...list, ...added];
		return { list: next, result: { added, total: next.length } };
	});
}

export function removeWord(db: Db, guildId: string, word: string): boolean {
	const w = word.toLowerCase();
	return editList(db, guildId, 'words', (list) => ({
		list: list.filter((x) => x !== w),
		result: list.includes(w),
	}));
}

export function addDomain(db: Db, guildId: string, domain: string): boolean {
	return editList(db, guildId, 'allowedDomains', (list) => {
		if (list.includes(domain)) return { list, result: false };
		if (list.length >= MAX_DOMAINS) {
			throw new UserError(`You can allow at most ${MAX_DOMAINS} domains.`);
		}
		return { list: [...list, domain], result: true };
	});
}

export function removeDomain(db: Db, guildId: string, domain: string): boolean {
	return editList(db, guildId, 'allowedDomains', (list) => ({
		list: list.filter((x) => x !== domain),
		result: list.includes(domain),
	}));
}

const exemptKey = (kind: 'role' | 'channel'): ListKey =>
	kind === 'role' ? 'exemptRoleIds' : 'exemptChannelIds';

export function addExemption(
	db: Db,
	guildId: string,
	kind: 'role' | 'channel',
	id: string,
): boolean {
	return editList(db, guildId, exemptKey(kind), (list) => {
		if (list.includes(id)) return { list, result: false };
		if (list.length >= MAX_EXEMPT) {
			throw new UserError(`You can exempt at most ${MAX_EXEMPT} ${kind}s.`);
		}
		return { list: [...list, id], result: true };
	});
}

export function removeExemption(
	db: Db,
	guildId: string,
	kind: 'role' | 'channel',
	id: string,
): boolean {
	return editList(db, guildId, exemptKey(kind), (list) => ({
		list: list.filter((x) => x !== id),
		result: list.includes(id),
	}));
}
