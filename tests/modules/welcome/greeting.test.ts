import { describe, expect, it } from 'vitest';
import { getGreetingConfig } from '../../../src/db/greeting-config.js';
import { createDb } from '../../../src/db/index.js';
import {
	assignableRoleIds,
	autoroleTiming,
	buildGreeting,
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
		['g', { position: 0, managed: false }],
		['low', { position: 1, managed: false }],
		['high', { position: 9, managed: false }],
		['bot', { position: 3, managed: true }],
	]);

	it('keeps only assignable roles, in order', () => {
		expect(
			assignableRoleIds(['high', 'low', 'gone', 'bot', 'g'], roles, 5, 'g'),
		).toEqual(['low']);
	});

	it('picks the timing from the screening state', () => {
		expect(autoroleTiming({ pending: true })).toBe('on_screening_pass');
		expect(autoroleTiming({ pending: false })).toBe('now');
	});

	it('detects a new boost only from a known null previous value', () => {
		expect(isNewBoost(null, new Date())).toBe(true);
		expect(isNewBoost(undefined, new Date())).toBe(false);
		expect(isNewBoost(new Date(), new Date())).toBe(false);
		expect(isNewBoost(null, null)).toBe(false);
	});
});
