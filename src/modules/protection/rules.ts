import type { ProtectionSettings, RaidAction } from './store.js';

export const RAID_JOINS = 10;
export const RAID_WINDOW_MS = 10_000;
export const RAID_MODE_MS = 600_000;
export const RAID_TIMEOUT_MS = 3_600_000;
export const NUKE_WINDOW_MS = 60_000;
export const NUKE_LIMITS = { channelDelete: 3, roleDelete: 3, ban: 5 } as const;

export type NukeKind = keyof typeof NUKE_LIMITS;

type RaidResult =
	| { action: 'none' }
	| { action: 'start'; userIds: string[] }
	| { action: 'raid' };

export function createRaidTracker(): {
	join(guildId: string, userId: string, now: number): RaidResult;
	isActive(guildId: string, now: number): boolean;
} {
	const guilds = new Map<
		string,
		{ joins: { id: string; at: number }[]; until: number }
	>();
	return {
		isActive: (guildId, now) => now < (guilds.get(guildId)?.until ?? 0),
		join(guildId, userId, now) {
			for (const [k, g] of guilds) {
				g.joins = g.joins.filter((j) => now - j.at < RAID_WINDOW_MS);
				if (now >= g.until && g.joins.length === 0) guilds.delete(k);
			}
			const g = guilds.get(guildId) ?? { joins: [], until: 0 };
			guilds.set(guildId, g);
			if (now < g.until) return { action: 'raid' };
			g.joins.push({ id: userId, at: now });
			if (g.joins.length <= RAID_JOINS) return { action: 'none' };
			const userIds = g.joins.map((j) => j.id);
			g.joins = [];
			g.until = now + RAID_MODE_MS;
			return { action: 'start', userIds };
		},
	};
}

export function createNukeTracker(): {
	record(
		guildId: string,
		executorId: string,
		kind: NukeKind,
		now: number,
	): boolean;
} {
	const seen = new Map<string, Map<NukeKind, number[]>>();
	return {
		record(guildId, executorId, kind, now) {
			for (const [k, kinds] of seen) {
				for (const [kind2, list] of kinds) {
					const fresh = list.filter((at) => now - at < NUKE_WINDOW_MS);
					if (fresh.length === 0) kinds.delete(kind2);
					else kinds.set(kind2, fresh);
				}
				if (kinds.size === 0) seen.delete(k);
			}
			const key = `${guildId}|${executorId}`;
			const kinds = seen.get(key) ?? new Map<NukeKind, number[]>();
			const list = [...(kinds.get(kind) ?? []), now];
			kinds.set(kind, list);
			seen.set(key, kinds);
			if (list.length <= NUKE_LIMITS[kind]) return false;
			seen.delete(key);
			return true;
		},
	};
}

export function isTooYoung(
	createdAt: Date,
	minDays: number,
	now: Date,
): boolean {
	if (minDays === 0) return false;
	return now.getTime() - createdAt.getTime() < minDays * 86_400_000;
}

export function isExempt(
	settings: ProtectionSettings,
	ownerId: string,
	botId: string,
	userId: string,
): boolean {
	return (
		userId === ownerId ||
		userId === botId ||
		settings.trustedIds.includes(userId)
	);
}

export function raidAlertText(
	roleIds: string[],
	action: RaidAction,
	joins: number,
): string {
	const mentions = roleIds.map((id) => `<@&${id}> `).join('');
	return `${mentions}Raid detected: ${joins} members joined in 10 seconds. Raid mode is on for 10 minutes: new members are ${action === 'timeout' ? 'timed out for 1 hour' : 'kicked'}.`;
}

export const NUKE_LABELS: Record<NukeKind, string> = {
	channelDelete: 'deleted channels',
	roleDelete: 'deleted roles',
	ban: 'banned members',
};

export function nukeAlertText(
	executorId: string,
	kind: NukeKind,
	outcome: 'stripped' | 'kicked' | 'failed',
	problems: string[],
): string {
	const result = {
		stripped: 'Their roles were removed.',
		kicked: 'The bot was kicked.',
		failed: 'I could not fully act:',
	}[outcome];
	const head = `Anti-nuke: <@${executorId}> ${NUKE_LABELS[kind]} too fast. ${result}`;
	return [head, ...problems].join('\n');
}

export function botBlockText(
	botId: string,
	executorId: string,
	kicked: boolean,
): string {
	return `Bot blocked: <@${botId}> was added by <@${executorId}>, who is not trusted. ${kicked ? 'It was kicked.' : 'I could not kick it.'}`;
}

export function youngAccountText(
	userId: string,
	days: number,
	kicked: boolean,
): string {
	return `<@${userId}> was ${kicked ? 'kicked' : 'not kicked (missing permission)'}: account younger than ${days} day(s).`;
}
