import { PermissionFlagsBits } from 'discord.js';
import { describe, expect, it } from 'vitest';
import {
	COMMAND_ACCESS,
	checkHierarchy,
	hasLevel,
	hierarchyMessage,
} from '../../src/core/permissions.js';

const cfg = { modRoleIds: ['mod'], adminRoleIds: ['adm'] };
const actor = (roleIds: string[], permissions = 0n, isOwner = false) => ({
	roleIds,
	permissions,
	isOwner,
});
const { ModerateMembers, BanMembers, Administrator, ManageGuild } =
	PermissionFlagsBits;

describe('hasLevel', () => {
	it('everyone is always allowed', () => {
		expect(hasLevel(actor([]), cfg, 'everyone')).toBe(true);
	});
	it('moderator role grants moderator level', () => {
		expect(hasLevel(actor(['mod']), cfg, 'moderator', ModerateMembers)).toBe(
			true,
		);
	});
	it('moderator cannot do admin things', () => {
		expect(hasLevel(actor(['mod']), cfg, 'admin', BanMembers)).toBe(false);
	});
	it('admin role includes moderator', () => {
		expect(hasLevel(actor(['adm']), cfg, 'moderator', ModerateMembers)).toBe(
			true,
		);
	});
	it('native permission grants access', () => {
		expect(hasLevel(actor([], BanMembers), cfg, 'admin', BanMembers)).toBe(
			true,
		);
	});
	it('wrong native permission does not', () => {
		expect(hasLevel(actor([], ModerateMembers), cfg, 'admin', BanMembers)).toBe(
			false,
		);
	});
	it('Administrator grants everything', () => {
		expect(hasLevel(actor([], Administrator), cfg, 'admin', BanMembers)).toBe(
			true,
		);
	});
	it('owner grants everything', () => {
		expect(hasLevel(actor([], 0n, true), cfg, 'admin', BanMembers)).toBe(true);
	});
	it('unrelated role is denied', () => {
		expect(hasLevel(actor(['autre']), cfg, 'moderator', ModerateMembers)).toBe(
			false,
		);
	});
	it('admin role without native permission works for admin level', () => {
		expect(hasLevel(actor(['adm']), cfg, 'admin')).toBe(true);
	});
});

describe('hasLevel native', () => {
	it('admin role alone is refused', () => {
		expect(hasLevel(actor(['adm']), cfg, 'native', ManageGuild)).toBe(false);
	});
	it('moderator role alone is refused', () => {
		expect(hasLevel(actor(['mod']), cfg, 'native', ManageGuild)).toBe(false);
	});
	it('native permission is allowed', () => {
		expect(hasLevel(actor([], ManageGuild), cfg, 'native', ManageGuild)).toBe(
			true,
		);
	});
	it('wrong native permission is refused', () => {
		expect(hasLevel(actor([], BanMembers), cfg, 'native', ManageGuild)).toBe(
			false,
		);
	});
	it('Administrator and owner are allowed', () => {
		expect(hasLevel(actor([], Administrator), cfg, 'native', ManageGuild)).toBe(
			true,
		);
		expect(hasLevel(actor([], 0n, true), cfg, 'native', ManageGuild)).toBe(
			true,
		);
	});
	it('no native permission given: only owner/Administrator', () => {
		expect(hasLevel(actor(['adm']), cfg, 'native')).toBe(false);
	});
});

describe('checkHierarchy', () => {
	const base = {
		actorId: 'a',
		actorTopPosition: 5,
		actorIsOwner: false,
		targetId: 't',
		targetTopPosition: 3,
		ownerId: 'o',
		botTopPosition: 10,
	};
	it('ok', () => expect(checkHierarchy(base)).toEqual({ ok: true }));
	it('self', () =>
		expect(checkHierarchy({ ...base, targetId: 'a' })).toEqual({
			ok: false,
			reason: 'self',
		}));
	it('owner', () =>
		expect(checkHierarchy({ ...base, targetId: 'o' })).toEqual({
			ok: false,
			reason: 'owner',
		}));
	it('actor too low', () =>
		expect(checkHierarchy({ ...base, targetTopPosition: 5 })).toEqual({
			ok: false,
			reason: 'actor_too_low',
		}));
	it('owner actor bypasses actor position', () =>
		expect(
			checkHierarchy({ ...base, targetTopPosition: 7, actorIsOwner: true }),
		).toEqual({
			ok: true,
		}));
	it('bot too low', () =>
		expect(
			checkHierarchy({ ...base, actorIsOwner: true, targetTopPosition: 10 }),
		).toEqual({
			ok: false,
			reason: 'bot_too_low',
		}));
});

describe('hierarchyMessage', () => {
	it('returns the English messages', () => {
		expect(hierarchyMessage('self')).toBe("You can't sanction yourself.");
		expect(hierarchyMessage('owner')).toBe(
			"You can't sanction the server owner.",
		);
		expect(hierarchyMessage('actor_too_low')).toBe(
			'This member has a role equal to or higher than yours.',
		);
		expect(hierarchyMessage('bot_too_low')).toBe(
			'My role is too low to sanction this member.',
		);
	});
});

describe('COMMAND_ACCESS', () => {
	it('maps commands to level and native permission', () => {
		for (const c of ['warn', 'warnings', 'unwarn', 'timeout', 'untimeout'])
			expect(COMMAND_ACCESS[c]).toEqual({
				level: 'moderator',
				native: PermissionFlagsBits.ModerateMembers,
			});
		expect(COMMAND_ACCESS.clear).toEqual({
			level: 'moderator',
			native: PermissionFlagsBits.ManageMessages,
		});
		expect(COMMAND_ACCESS.kick).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.KickMembers,
		});
		expect(COMMAND_ACCESS.ban).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.BanMembers,
		});
		expect(COMMAND_ACCESS.unban).toEqual({
			level: 'admin',
			native: PermissionFlagsBits.BanMembers,
		});
		expect(COMMAND_ACCESS.config).toEqual({
			level: 'native',
			native: PermissionFlagsBits.ManageGuild,
		});
		expect(COMMAND_ACCESS.report).toEqual({
			level: 'moderator',
			native: PermissionFlagsBits.ModerateMembers,
		});
	});
});
