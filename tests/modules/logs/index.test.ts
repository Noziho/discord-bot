import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	consumeBotAction,
	markBotAction,
	resetBotActions,
} from '../../../src/core/bot-actions.js';
import type { BotContext } from '../../../src/core/module.js';
import { updateGuildConfig } from '../../../src/db/guild-config.js';
import { createDb } from '../../../src/db/index.js';
import { logsModule, timing } from '../../../src/modules/logs/index.js';

const handler = (name: string) =>
	// biome-ignore lint/suspicious/noExplicitAny: test helper
	(logsModule.events ?? []).find((e) => e.event === name) as any;

describe('logs module', () => {
	const send = vi.fn();
	let ctx: BotContext;
	beforeEach(() => {
		resetBotActions();
		send.mockReset().mockResolvedValue(undefined);
		timing.wait = async () => {};
		const db = createDb(':memory:');
		updateGuildConfig(db, 'g', { logChannelId: 'log' });
		ctx = {
			db,
			logger: { warn: vi.fn() },
			client: {
				channels: {
					cache: { get: () => ({ isTextBased: () => true, send }) },
				},
			},
		} as unknown as BotContext;
	});

	it('ban via the bot gives a short log with the case number', async () => {
		markBotAction('g', 'u', 'ban', 7);
		await handler('guildBanAdd').execute(ctx, {
			guild: { id: 'g' },
			user: { id: 'u', tag: 'a#1' },
		});
		const embed = send.mock.calls[0]?.[0].embeds[0].toJSON();
		expect(embed.description).toContain('case #7');
	});

	it('consumes ban/unban markers even without a log channel', async () => {
		const db = createDb(':memory:');
		const bare = { ...ctx, db } as unknown as BotContext;
		markBotAction('g', 'u', 'ban', 7);
		markBotAction('g', 'u', 'unban', 8);
		await handler('guildBanAdd').execute(bare, {
			guild: { id: 'g' },
			user: { id: 'u', tag: 'a#1' },
		});
		await handler('guildBanRemove').execute(bare, {
			guild: { id: 'g' },
			user: { id: 'u', tag: 'a#1' },
		});
		expect(consumeBotAction('g', 'u', 'ban')).toBeNull();
		expect(consumeBotAction('g', 'u', 'unban')).toBeNull();
		expect(send).not.toHaveBeenCalled();
	});

	it('ignores bot authors and DMs on delete', async () => {
		await handler('messageDelete').execute(ctx, {
			guildId: 'g',
			author: { bot: true },
		});
		await handler('messageDelete').execute(ctx, { guildId: null });
		expect(send).not.toHaveBeenCalled();
	});

	it('skips edits with identical content and survives send errors', async () => {
		await handler('messageUpdate').execute(
			ctx,
			{ guildId: 'g', content: 'a' },
			{ guildId: 'g', content: 'a', channelId: 'c', url: 'u' },
		);
		expect(send).not.toHaveBeenCalled();
		send.mockRejectedValue(new Error('boom'));
		await handler('messageDelete').execute(ctx, {
			guildId: 'g',
			channelId: 'c',
			content: null,
			author: null,
			attachments: new Map(),
		});
		expect(send).toHaveBeenCalled();
	});
});
