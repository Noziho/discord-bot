import { describe, expect, it } from 'vitest';
import {
	botInfoEmbed,
	serverInfoEmbed,
	userInfoEmbed,
} from '../../../src/modules/utility/format.js';

const now = new Date('2026-12-10T00:00:00Z');
const u = {
	id: '1',
	tag: 'alice',
	avatarUrl: 'https://x/a.png',
	createdAt: new Date('2026-12-07T00:00:00Z'),
	bot: false,
};

describe('utility embeds', () => {
	it('userInfoEmbed for a member lists roles and join date', () => {
		const e = userInfoEmbed(
			u,
			{
				joinedAt: new Date('2026-12-08T00:00:00Z'),
				nickname: null,
				roleIds: ['r1', 'r2'],
			},
			now,
		).toJSON();
		const f = Object.fromEntries(e.fields?.map((x) => [x.name, x.value]) ?? []);
		expect(e.title).toBe('alice');
		expect(f['Account created']).toContain('3d ago');
		expect(f['Roles (2)']).toBe('<@&r1> <@&r2>');
		expect(f.Nickname).toBe('None');
		expect(f.Bot).toBe('No');
	});

	it('userInfoEmbed for a non-member says so', () => {
		const f = userInfoEmbed(u, null, now).toJSON().fields ?? [];
		expect(f.find((x) => x.name === 'Member')?.value).toBe(
			'Not in this server',
		);
	});

	it('userInfoEmbed keeps huge role lists within limits', () => {
		const roleIds = Array.from(
			{ length: 300 },
			(_, i) => `${100000000000000000 + i}`,
		);
		const f =
			userInfoEmbed(u, { joinedAt: null, nickname: 'x', roleIds }, now).toJSON()
				.fields ?? [];
		for (const x of f) expect(x.value.length).toBeLessThanOrEqual(1024);
		expect(f.find((x) => x.name === 'Joined server')?.value).toBe('Unknown');
	});

	it('serverInfoEmbed shows boosts with level', () => {
		const f =
			serverInfoEmbed({
				name: 'S',
				id: '9',
				iconUrl: null,
				ownerId: '2',
				createdAt: now,
				memberCount: 10,
				channelCount: 4,
				roleCount: 3,
				boostCount: 7,
				boostTier: 2,
			}).toJSON().fields ?? [];
		expect(f.find((x) => x.name === 'Boosts')?.value).toBe('7 (level 2)');
		expect(f.find((x) => x.name === 'Owner')?.value).toBe('<@2>');
	});

	it('botInfoEmbed formats uptime and memory', () => {
		const f =
			botInfoEmbed({
				tag: 'bot',
				guildCount: 3,
				uptimeMs: 90_061_500,
				memoryMb: 87.6,
				nodeVersion: 'v26.13.1',
				discordJsVersion: '14.28.1',
			}).toJSON().fields ?? [];
		expect(f.find((x) => x.name === 'Uptime')?.value).toBe('1d 1h 1m 1s');
		expect(f.find((x) => x.name === 'Memory')?.value).toBe('87 MB');
	});
});
