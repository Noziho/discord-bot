import { levelFromXp } from '../../core/level-math.js';
import { truncate } from '../../core/text.js';
import type { LevelConfig, LevelReward } from '../../db/levels.js';

export const VOICE_XP_PER_MINUTE = 10;
export const TEXT_COOLDOWN_MS = 60_000;

export function messageXp(random: () => number, multiplier: number): number {
	const base = 15 + Math.floor(random() * 11);
	return Math.round(base * multiplier);
}

export function multiplierFor(
	memberRoleIds: ReadonlySet<string>,
	multipliers: { roleId: string; value: number }[],
): number {
	let best = 1;
	let found = false;
	for (const m of multipliers) {
		if (!memberRoleIds.has(m.roleId)) continue;
		if (!found || m.value > best) best = m.value;
		found = true;
	}
	return best;
}

export function isExcluded(
	cfg: Pick<LevelConfig, 'excludedChannelIds' | 'excludedRoleIds'>,
	channelIds: string[],
	memberRoleIds: ReadonlySet<string>,
): boolean {
	if (channelIds.some((id) => cfg.excludedChannelIds.includes(id))) return true;
	return cfg.excludedRoleIds.some((id) => memberRoleIds.has(id));
}

export type VoiceMember = { userId: string; bot: boolean; deaf: boolean };

export function voiceEarners(
	members: VoiceMember[],
	isAfkChannel: boolean,
): string[] {
	if (isAfkChannel) return [];
	const earners = members.filter((m) => !m.bot && !m.deaf).map((m) => m.userId);
	return earners.length >= 2 ? earners : [];
}

export function rewardRoleChanges(
	rewards: LevelReward[],
	level: number,
	mode: 'stack' | 'replace',
	memberRoleIds: ReadonlySet<string>,
): { add: string[]; remove: string[] } {
	const reached = rewards.filter((r) => r.level <= level);
	let wanted: Set<string>;
	if (mode === 'stack') {
		wanted = new Set(reached.map((r) => r.roleId));
	} else {
		const top = Math.max(...reached.map((r) => r.level));
		wanted = new Set(
			reached.filter((r) => r.level === top).map((r) => r.roleId),
		);
	}
	const add: string[] = [];
	const remove: string[] = [];
	for (const r of rewards) {
		if (wanted.has(r.roleId)) {
			if (!memberRoleIds.has(r.roleId) && !add.includes(r.roleId))
				add.push(r.roleId);
		} else if (memberRoleIds.has(r.roleId) && !remove.includes(r.roleId)) {
			remove.push(r.roleId);
		}
	}
	return { add, remove };
}

export function renderLevelMessage(
	template: string,
	userId: string,
	level: number,
): string {
	const out = template.replace(/\{(user|level)\}/g, (_m, key: string) =>
		key === 'user' ? `<@${userId}>` : String(level),
	);
	return truncate(out, 2000);
}

export function leveledUp(before: number, after: number): number | null {
	const next = levelFromXp(after).level;
	return next > levelFromXp(before).level ? next : null;
}
