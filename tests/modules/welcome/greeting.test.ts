import { PermissionFlagsBits } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { getGreetingConfig } from '../../../src/db/greeting-config.js';
import { createDb } from '../../../src/db/index.js';
import {
	assignableRoleIds,
	autoroleTiming,
	buildGreeting,
	DANGEROUS_ROLE_PERMISSIONS,
	isNewBoost,
} from '../../../src/modules/welcome/greeting.js';

const getDefaults = () => getGreetingConfig(createDb(':memory:'), 'g');
const t = {
	userId: '1',
	username: 'alice',
	server: 'Cool',
	count: 42,
	avatarUrl: 'https://cdn/a.png',
};
const noNet = { fetchAvatar: async () => null, fetchBg: async () => null };

describe('buildGreeting', () => {
	it('welcome: renders content, attaches the card, pings only the member', async () => {
		const cfg = {
			...getDefaults(),
			welcomeMessage: '@everyone <@&9> welcome {user}',
		};
		const p = await buildGreeting('welcome', cfg, t, noNet);
		expect(p.content).toBe('@everyone <@&9> welcome <@1>');
		expect(p.allowedMentions).toEqual({ users: ['1'] });
		expect(p.files).toHaveLength(1);
		expect(p.files[0]?.name).toBe('greeting.png');
	});

	it('no image when disabled, and boost is text only', async () => {
		expect(
			(
				await buildGreeting(
					'goodbye',
					{ ...getDefaults(), goodbyeImage: false },
					t,
					noNet,
				)
			).files,
		).toEqual([]);
		expect(
			(await buildGreeting('boost', getDefaults(), t, noNet)).files,
		).toEqual([]);
	});

	it('still builds the card when the background fails', async () => {
		const p = await buildGreeting(
			'welcome',
			{ ...getDefaults(), welcomeBackground: 'https://bad' },
			t,
			noNet,
		);
		expect(p.files).toHaveLength(1);
	});

	it('only fetches the background when configured, and tolerates a failing avatar fetch', async () => {
		const urls: string[] = [];
		const deps = {
			fetchAvatar: async () => {
				throw new Error('boom');
			},
			fetchBg: async (u: string) => {
				urls.push(u);
				return null;
			},
		};
		await buildGreeting('welcome', getDefaults(), t, deps);
		expect(urls).toEqual([]);
		const p = await buildGreeting(
			'welcome',
			{ ...getDefaults(), welcomeBackground: 'https://bg' },
			t,
			deps,
		);
		expect(urls).toEqual(['https://bg']);
		expect(p.files).toHaveLength(1);
	});
});

describe('auto role rules', () => {
	const roles = new Map([
		['g', { position: 0, managed: false, permissions: 0n }],
		['low', { position: 1, managed: false, permissions: 0n }],
		['high', { position: 9, managed: false, permissions: 0n }],
		['bot', { position: 3, managed: true, permissions: 0n }],
		['admin', { position: 2, managed: false, permissions: 8n }],
		[
			'ban',
			{
				position: 2,
				managed: false,
				permissions: PermissionFlagsBits.BanMembers,
			},
		],
		[
			'chat',
			{
				position: 2,
				managed: false,
				permissions: PermissionFlagsBits.SendMessages,
			},
		],
	]);

	it('keeps only assignable roles, in order', () => {
		expect(
			assignableRoleIds(['high', 'low', 'gone', 'bot', 'g'], roles, 5, 'g'),
		).toEqual(['low']);
	});

	it('drops roles with dangerous permissions', () => {
		expect(
			assignableRoleIds(['admin', 'ban', 'chat', 'low'], roles, 5, 'g'),
		).toEqual(['chat', 'low']);
		expect(
			DANGEROUS_ROLE_PERMISSIONS & PermissionFlagsBits.ManageRoles,
		).not.toBe(0n);
		expect(DANGEROUS_ROLE_PERMISSIONS & PermissionFlagsBits.SendMessages).toBe(
			0n,
		);
	});

	it('picks the timing from the screening state', () => {
		expect(autoroleTiming({ pending: true })).toBe('on_screening_pass');
		expect(autoroleTiming({ pending: false })).toBe('now');
	});

	it('detects a new boost from a known null previous value', () => {
		const now = new Date('2026-01-01T00:00:00Z');
		expect(isNewBoost(null, now, now)).toBe(true);
		expect(isNewBoost(new Date(), new Date(), now)).toBe(false);
		expect(isNewBoost(null, null, now)).toBe(false);
	});

	it('for an uncached member, only trusts a very recent boost', () => {
		const now = new Date('2026-01-01T00:00:00Z');
		expect(isNewBoost(undefined, new Date(now.getTime() - 30_000), now)).toBe(
			true,
		);
		expect(isNewBoost(undefined, new Date(now.getTime() - 60_000), now)).toBe(
			true,
		);
		expect(isNewBoost(undefined, new Date(now.getTime() - 61_000), now)).toBe(
			false,
		);
		expect(isNewBoost(undefined, null, now)).toBe(false);
	});
});
