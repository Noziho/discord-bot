import { PermissionFlagsBits } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { COMMAND_ACCESS } from '../../src/core/permissions.js';
import { createRegistry } from '../../src/core/registry.js';
import { allModules } from '../../src/modules/index.js';

describe('allModules', () => {
	it('builds a registry exposing the expected commands', () => {
		const registry = createRegistry(allModules);
		const json = registry.commandsJson();
		const names = json.map((c) => c.name).sort();
		expect(names).toEqual(
			[
				'warn',
				'warnings',
				'unwarn',
				'timeout',
				'untimeout',
				'clear',
				'kick',
				'ban',
				'unban',
				'config',
				'report',
				'Report message',
				'user',
				'avatar',
				'server',
				'ping',
				'botinfo',
				'embed',
				'welcome',
				'goodbye',
				'boost',
				'roles',
				'color',
				'levels',
				'xp',
				'rank',
				'top',
				'tickets',
				'ticket',
				'application',
				'giveaway',
				'automod',
				'protection',
				'backup',
				'voice',
				'counter',
				'autoresponse',
				'automation',
				'stats',
				'game',
			].sort(),
		);
		for (const c of json) expect(c.default_member_permissions).toBeUndefined();
	});

	it('every slash command access matches COMMAND_ACCESS', () => {
		const slash = allModules.flatMap((m) => m.commands ?? []);
		expect(slash).toHaveLength(39);
		for (const c of slash) {
			expect(c.access).toEqual(COMMAND_ACCESS[c.data.name]);
		}
	});

	it('gives /roles admin access with Manage Server', () => {
		expect(COMMAND_ACCESS.roles).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.ManageGuild,
		});
	});

	it('gives /tickets admin access with Manage Server', () => {
		expect(COMMAND_ACCESS.tickets).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.ManageGuild,
		});
	});

	it('gives /application admin access with Manage Server', () => {
		expect(COMMAND_ACCESS.application).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.ManageGuild,
		});
	});

	it('gives /automod admin access with Manage Server', () => {
		expect(COMMAND_ACCESS.automod).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.ManageGuild,
		});
	});

	it('gives /protection admin access with Manage Server', () => {
		expect(COMMAND_ACCESS.protection).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.ManageGuild,
		});
	});

	it('gives /backup admin access with Manage Server', () => {
		expect(COMMAND_ACCESS.backup).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.ManageGuild,
		});
	});

	it('gives /voice to everyone and its hub subcommands admin access', () => {
		expect(COMMAND_ACCESS.voice).toEqual({ level: 'everyone' });
		expect(COMMAND_ACCESS['voice hub']).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.ManageGuild,
		});
		expect(COMMAND_ACCESS['voice kick']).toEqual({
			level: 'moderator',
			native: PermissionFlagsBits.MoveMembers,
		});
	});

	it('gives /autoresponse admin access', () => {
		expect(COMMAND_ACCESS.autoresponse).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.ManageGuild,
		});
	});

	it('gives /automation admin access', () => {
		expect(COMMAND_ACCESS.automation).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.ManageGuild,
		});
	});

	it('gives /counter admin access', () => {
		expect(COMMAND_ACCESS.counter).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.ManageGuild,
		});
	});

	it('gives /stats to everyone', () => {
		expect(COMMAND_ACCESS.stats).toEqual({ level: 'everyone' });
	});

	it('gives /giveaway moderator access', () => {
		expect(COMMAND_ACCESS.giveaway).toEqual({ level: 'moderator' });
	});

	it('gives /ticket to everyone', () => {
		expect(COMMAND_ACCESS.ticket).toEqual({ level: 'everyone' });
	});

	it('gives /color to moderators and its palette to admins', () => {
		expect(COMMAND_ACCESS.color).toEqual({
			level: 'moderator',
			native: PermissionFlagsBits.ManageRoles,
		});
		expect(COMMAND_ACCESS['color palette']).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.ManageGuild,
		});
	});

	it('gives /levels and /xp admin access, /rank and /top to everyone', () => {
		const admin = {
			level: 'admin',
			native: PermissionFlagsBits.ManageGuild,
		};
		expect(COMMAND_ACCESS.levels).toEqual(admin);
		expect(COMMAND_ACCESS.xp).toEqual(admin);
		expect(COMMAND_ACCESS.rank).toEqual({ level: 'everyone' });
		expect(COMMAND_ACCESS.top).toEqual({ level: 'everyone' });
	});
});
