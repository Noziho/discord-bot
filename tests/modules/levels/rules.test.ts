import { describe, expect, it } from 'vitest';
import { levelFromXp } from '../../../src/core/level-math.js';
import {
	isExcluded,
	leveledUp,
	messageXp,
	multiplierFor,
	renderLevelMessage,
	rewardRoleChanges,
	type VoiceMember,
	voiceEarners,
} from '../../../src/modules/levels/rules.js';

describe('level rules', () => {
	it('gives 15 to 25 XP, scaled and rounded', () => {
		expect(messageXp(() => 0, 1)).toBe(15);
		expect(messageXp(() => 0.9999, 1)).toBe(25);
		expect(messageXp(() => 0, 1.5)).toBe(23); // 22.5 → 23
	});
	it('takes the highest multiplier', () => {
		expect(
			multiplierFor(new Set(['a', 'b']), [
				{ roleId: 'a', value: 1.5 },
				{ roleId: 'b', value: 2 },
			]),
		).toBe(2);
		expect(multiplierFor(new Set(['x']), [{ roleId: 'a', value: 1.5 }])).toBe(
			1,
		);
	});
	it('excludes threads of excluded channels', () => {
		const cfg = { excludedChannelIds: ['parent'], excludedRoleIds: [] };
		expect(isExcluded(cfg, ['thread', 'parent'], new Set())).toBe(true);
		expect(isExcluded(cfg, ['other'], new Set())).toBe(false);
		expect(
			isExcluded(
				{ excludedChannelIds: [], excludedRoleIds: ['r'] },
				['c'],
				new Set(['r']),
			),
		).toBe(true);
	});
	it('excludes forum posts and categories', () => {
		const cfg = { excludedChannelIds: ['forum', 'cat'], excludedRoleIds: [] };
		// Post (thread) -> forum parent -> category.
		expect(isExcluded(cfg, ['post', 'forum', 'cat2'], new Set())).toBe(true);
		expect(isExcluded(cfg, ['post', 'other', 'cat'], new Set())).toBe(true);
		expect(isExcluded(cfg, ['voice', 'cat'], new Set())).toBe(true);
	});
	it('needs two listening humans outside AFK', () => {
		const u = (id: string, o: Partial<VoiceMember> = {}) => ({
			userId: id,
			bot: false,
			deaf: false,
			...o,
		});
		expect(voiceEarners([u('a'), u('b')], false)).toEqual(['a', 'b']);
		expect(voiceEarners([u('a'), u('b', { deaf: true })], false)).toEqual([]);
		expect(voiceEarners([u('a'), u('bot', { bot: true })], false)).toEqual([]);
		expect(voiceEarners([u('a'), u('b')], true)).toEqual([]);
	});
	it('stacks or replaces rewards', () => {
		const r = (level: number, roleId: string) => ({
			id: level,
			guildId: 'g',
			level,
			roleId,
		});
		const rewards = [r(5, 'r5'), r(10, 'r10'), r(20, 'r20')];
		expect(rewardRoleChanges(rewards, 12, 'stack', new Set(['r20']))).toEqual({
			add: ['r5', 'r10'],
			remove: ['r20'],
		});
		expect(rewardRoleChanges(rewards, 12, 'replace', new Set(['r5']))).toEqual({
			add: ['r10'],
			remove: ['r5'],
		});
		expect(rewardRoleChanges(rewards, 3, 'replace', new Set())).toEqual({
			add: [],
			remove: [],
		});
	});
	it('renders {user} and {level}', () => {
		expect(renderLevelMessage('GG {user} → {level} {x}', 'u', 7)).toBe(
			'GG <@u> → 7 {x}',
		);
		expect(renderLevelMessage('a'.repeat(3000), 'u', 1).length).toBe(2000);
	});
	it('detects multi-level jumps', () => {
		expect(leveledUp(0, 99)).toBeNull();
		expect(leveledUp(0, 1000)).toBe(levelFromXp(1000).level);
	});
});
