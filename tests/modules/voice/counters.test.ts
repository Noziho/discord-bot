import { Collection } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import type { BotContext } from '../../../src/core/module.js';
import { createDb } from '../../../src/db/index.js';
import { refreshCounters } from '../../../src/modules/voice/counters.js';
import { addCounter, listCounters } from '../../../src/modules/voice/store.js';

function fakeGuild(
	channels: Record<string, unknown>,
	available = true,
): unknown {
	return {
		available,
		memberCount: 5,
		members: { cache: new Collection(), fetch: vi.fn() },
		voiceStates: { cache: new Collection() },
		premiumSubscriptionCount: 2,
		channels: { cache: new Map(Object.entries(channels)) },
	};
}

function setup(guild: unknown) {
	const db = createDb(':memory:');
	const logger = { warn: vi.fn() };
	const ctx = {
		db,
		logger,
		client: { guilds: { cache: new Map([['g1', guild]]) } },
	} as never as BotContext;
	return { db, ctx };
}

describe('refreshCounters', () => {
	it('removes a counter whose channel is missing', async () => {
		const { db, ctx } = setup(fakeGuild({}));
		addCounter(db, { guildId: 'g1', channelId: 'c1', type: 'members' });
		await refreshCounters(ctx);
		expect(listCounters(db)).toHaveLength(0);
	});

	it('keeps going after a failed rename', async () => {
		const bad = {
			name: 'x',
			setName: vi.fn().mockRejectedValue(new Error('no')),
		};
		const good = { name: 'x', setName: vi.fn().mockResolvedValue(undefined) };
		const { db, ctx } = setup(fakeGuild({ c1: bad, c2: good }));
		addCounter(db, { guildId: 'g1', channelId: 'c1', type: 'members' });
		addCounter(db, { guildId: 'g1', channelId: 'c2', type: 'boosts' });
		await refreshCounters(ctx);
		expect(bad.setName).toHaveBeenCalled();
		expect(good.setName).toHaveBeenCalledWith('Boosts: 2', 'Counter update');
	});

	it('does not rename an up-to-date counter', async () => {
		const ch = { name: 'Members: 5', setName: vi.fn() };
		const { db, ctx } = setup(fakeGuild({ c1: ch }));
		addCounter(db, { guildId: 'g1', channelId: 'c1', type: 'members' });
		await refreshCounters(ctx);
		expect(ch.setName).not.toHaveBeenCalled();
	});

	it('keeps the rows of an unavailable guild', async () => {
		const { db, ctx } = setup(fakeGuild({}, false));
		addCounter(db, { guildId: 'g1', channelId: 'c1', type: 'members' });
		await refreshCounters(ctx);
		expect(listCounters(db)).toHaveLength(1);
	});
});
