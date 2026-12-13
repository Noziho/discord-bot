import { EventEmitter } from 'node:events';
import { type Client, type Interaction, PermissionFlagsBits } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { UserError } from '../../src/core/errors.js';
import type { BotContext, Module } from '../../src/core/module.js';
import {
	actorFromInteraction,
	createRegistry,
} from '../../src/core/registry.js';
import { createDb } from '../../src/db/index.js';

function makeCtx() {
	const logger = { error: vi.fn(), info: vi.fn(), warn: vi.fn() };
	const ctx = {
		client: new EventEmitter() as unknown as Client,
		db: createDb(':memory:'),
		logger,
		scheduler: {},
	} as unknown as BotContext;
	return { ctx, logger };
}

function cmd(
	name: string,
	execute: (...a: unknown[]) => Promise<void> = async () => {},
	access: { level: 'everyone' | 'moderator' | 'admin'; native?: bigint } = {
		level: 'everyone',
	},
) {
	return {
		data: { name, toJSON: () => ({ name, description: name }) },
		access,
		execute: vi.fn(execute),
	} as never;
}

function fakeSlash(name: string, over: Record<string, unknown> = {}) {
	return {
		isChatInputCommand: () => true,
		isMessageContextMenuCommand: () => false,
		isUserContextMenuCommand: () => false,
		isMessageComponent: () => false,
		isModalSubmit: () => false,
		isRepliable: () => true,
		commandName: name,
		guildId: 'g1',
		guild: { ownerId: 'owner' },
		user: { id: 'u1' },
		member: { roles: [] },
		memberPermissions: { bitfield: 0n },
		replied: false,
		deferred: false,
		reply: vi.fn(async () => {}),
		followUp: vi.fn(async () => {}),
		...over,
	};
}

const mod = (name: string, ...commands: unknown[]): Module => ({
	name,
	commands: commands as never,
});

describe('createRegistry', () => {
	it('rejects a duplicate command name', () => {
		expect(() =>
			createRegistry([mod('a', cmd('ping')), mod('b', cmd('ping'))]),
		).toThrow(/ping/);
	});

	it('rejects a duplicate component prefix', () => {
		const c = { prefix: 'report', execute: async () => {} };
		expect(() =>
			createRegistry([
				{ name: 'a', components: [c] },
				{ name: 'b', components: [c] },
			]),
		).toThrow(/report/);
	});

	it('exposes the commands JSON', () => {
		const r = createRegistry([mod('a', cmd('ping'))]);
		expect(r.commandsJson()).toEqual([{ name: 'ping', description: 'ping' }]);
	});
});

describe('setup', () => {
	it('calls each module setup once with the ctx, in order', () => {
		const { ctx } = makeCtx();
		const calls: string[] = [];
		const a = vi.fn(() => {
			calls.push('a');
		});
		const b = vi.fn(() => {
			calls.push('b');
		});
		createRegistry([
			{ name: 'a', setup: a },
			{ name: 'none' },
			{ name: 'b', setup: b },
		]).setup(ctx);
		expect(calls).toEqual(['a', 'b']);
		expect(a).toHaveBeenCalledTimes(1);
		expect(a).toHaveBeenCalledWith(ctx);
		expect(b).toHaveBeenCalledWith(ctx);
	});

	it('logs a failing setup and still runs the next module', () => {
		const { ctx, logger } = makeCtx();
		const next = vi.fn();
		createRegistry([
			{
				name: 'bad',
				setup: () => {
					throw new Error('boom');
				},
			},
			{ name: 'ok', setup: next },
		]).setup(ctx);
		expect(logger.error).toHaveBeenCalledTimes(1);
		expect(next).toHaveBeenCalledWith(ctx);
	});
});

describe('handleInteraction', () => {
	it('routes to the right command', async () => {
		const c = cmd('ping');
		const { ctx } = makeCtx();
		const i = fakeSlash('ping');
		await createRegistry([mod('a', c)]).handleInteraction(i as never, ctx);
		expect(
			(c as { execute: ReturnType<typeof vi.fn> }).execute,
		).toHaveBeenCalledTimes(1);
	});

	it('refuses a member without the required level, without executing', async () => {
		const c = cmd('ban', async () => {}, {
			level: 'admin',
			native: PermissionFlagsBits.BanMembers,
		});
		const { ctx } = makeCtx();
		const i = fakeSlash('ban');
		await createRegistry([mod('a', c)]).handleInteraction(i as never, ctx);
		expect(
			(c as { execute: ReturnType<typeof vi.fn> }).execute,
		).not.toHaveBeenCalled();
		const arg = i.reply.mock.calls[0]?.[0] as {
			flags?: unknown;
			embeds: unknown[];
		};
		expect(JSON.stringify(arg)).toContain("You don't have permission");
		expect(arg.flags).toBeDefined();
	});

	it('allows through the native permission', async () => {
		const c = cmd('ban', async () => {}, {
			level: 'admin',
			native: PermissionFlagsBits.BanMembers,
		});
		const { ctx } = makeCtx();
		const i = fakeSlash('ban', {
			memberPermissions: { bitfield: PermissionFlagsBits.BanMembers },
		});
		await createRegistry([mod('a', c)]).handleInteraction(i as never, ctx);
		expect(
			(c as { execute: ReturnType<typeof vi.fn> }).execute,
		).toHaveBeenCalled();
	});

	it('applies the access level to context menus too', async () => {
		const menu = cmd('Report message', async () => {}, {
			level: 'moderator',
			native: PermissionFlagsBits.ModerateMembers,
		});
		const registry = createRegistry([
			{ name: 'a', contextMenus: [menu] } as never,
		]);
		const { ctx } = makeCtx();
		const asMenu = {
			isChatInputCommand: () => false,
			isMessageContextMenuCommand: () => true,
		};
		const denied = fakeSlash('Report message', asMenu);
		await registry.handleInteraction(denied as never, ctx);
		const exec = (menu as { execute: ReturnType<typeof vi.fn> }).execute;
		expect(exec).not.toHaveBeenCalled();
		expect(JSON.stringify(denied.reply.mock.calls[0])).toContain('permission');
		const mod = fakeSlash('Report message', {
			...asMenu,
			memberPermissions: { bitfield: PermissionFlagsBits.ModerateMembers },
		});
		await registry.handleInteraction(mod as never, ctx);
		expect(exec).toHaveBeenCalledTimes(1);
	});

	it('refuses a non-everyone command outside a server', async () => {
		const c = cmd('ban', async () => {}, { level: 'admin' });
		const { ctx } = makeCtx();
		const i = fakeSlash('ban', { guildId: null, guild: null, member: null });
		await createRegistry([mod('a', c)]).handleInteraction(i as never, ctx);
		expect(
			(c as { execute: ReturnType<typeof vi.fn> }).execute,
		).not.toHaveBeenCalled();
		expect(JSON.stringify(i.reply.mock.calls[0])).toContain('permission');
	});

	it('turns a UserError into an ephemeral reply with its message', async () => {
		const c = cmd('x', async () => {
			throw new UserError('Nope, bad input.');
		});
		const { ctx, logger } = makeCtx();
		const i = fakeSlash('x');
		await createRegistry([mod('a', c)]).handleInteraction(i as never, ctx);
		expect(JSON.stringify(i.reply.mock.calls[0])).toContain('Nope, bad input.');
		expect(logger.error).not.toHaveBeenCalled();
	});

	it('hides an unexpected error and logs it', async () => {
		const c = cmd('x', async () => {
			throw new Error('boom');
		});
		const { ctx, logger } = makeCtx();
		const i = fakeSlash('x');
		await createRegistry([mod('a', c)]).handleInteraction(i as never, ctx);
		const sent = JSON.stringify(i.reply.mock.calls[0]);
		expect(sent).toContain('Something went wrong.');
		expect(sent).not.toContain('boom');
		expect(logger.error).toHaveBeenCalled();
	});

	it('uses followUp when the interaction is already deferred', async () => {
		const c = cmd('x', async () => {
			throw new UserError('late');
		});
		const { ctx } = makeCtx();
		const i = fakeSlash('x', { deferred: true });
		await createRegistry([mod('a', c)]).handleInteraction(i as never, ctx);
		expect(i.followUp).toHaveBeenCalled();
		expect(i.reply).not.toHaveBeenCalled();
	});

	it('swallows and logs an error inside replyError', async () => {
		const c = cmd('x', async () => {
			throw new UserError('late');
		});
		const { ctx, logger } = makeCtx();
		const i = fakeSlash('x', {
			reply: vi.fn(async () => {
				throw new Error('discord down');
			}),
		});
		await expect(
			createRegistry([mod('a', c)]).handleInteraction(i as never, ctx),
		).resolves.toBeUndefined();
		expect(logger.error).toHaveBeenCalled();
	});

	it('routes a button by prefix', async () => {
		const execute = vi.fn(async () => {});
		const other = vi.fn(async () => {});
		const { ctx } = makeCtx();
		const reg = createRegistry([
			{
				name: 'a',
				components: [
					{ prefix: 'report', execute },
					{ prefix: 'rep', execute: other },
				],
			},
		]);
		const i = {
			isChatInputCommand: () => false,
			isMessageContextMenuCommand: () => false,
			isUserContextMenuCommand: () => false,
			isMessageComponent: () => true,
			isModalSubmit: () => false,
			isRepliable: () => true,
			customId: 'report:close:42',
			replied: false,
			deferred: false,
			reply: vi.fn(),
			followUp: vi.fn(),
		};
		await reg.handleInteraction(i as unknown as Interaction, ctx);
		expect(execute).toHaveBeenCalledTimes(1);
		expect(other).not.toHaveBeenCalled();
	});
});

describe('attachEvents', () => {
	it('a throwing event handler interrupts nothing', async () => {
		const { ctx, logger } = makeCtx();
		const client = new EventEmitter() as unknown as Client;
		const ok = vi.fn(async () => {});
		createRegistry([
			{
				name: 'a',
				events: [
					{
						event: 'guildMemberAdd',
						execute: async () => {
							throw new Error('evt boom');
						},
					},
					{ event: 'guildMemberAdd', execute: ok },
				],
			},
		]).attachEvents(client, ctx);
		expect(() => client.emit('guildMemberAdd', {})).not.toThrow();
		await new Promise((r) => setTimeout(r, 0));
		expect(logger.error).toHaveBeenCalled();
		expect(ok).toHaveBeenCalled();
	});
});

describe('actorFromInteraction', () => {
	it('handles an API member (roles: string[])', () => {
		const a = actorFromInteraction(
			fakeSlash('x', {
				member: { roles: ['r1'] },
				memberPermissions: { bitfield: 8n },
			}) as never,
		);
		expect(a).toEqual({ roleIds: ['r1'], permissions: 8n, isOwner: false });
	});
	it('handles a GuildMember (roles.cache) and the owner', () => {
		const a = actorFromInteraction(
			fakeSlash('x', {
				member: { roles: { cache: new Map([['r2', {}]]) } },
				user: { id: 'owner' },
			}) as never,
		);
		expect(a.roleIds).toEqual(['r2']);
		expect(a.isOwner).toBe(true);
	});
	it('no member: no roles, permissions 0', () => {
		const a = actorFromInteraction(
			fakeSlash('x', { member: null, memberPermissions: null }) as never,
		);
		expect(a).toEqual({ roleIds: [], permissions: 0n, isOwner: false });
	});
});
