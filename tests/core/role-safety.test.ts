import { PermissionFlagsBits } from 'discord.js';
import { describe, expect, it } from 'vitest';
import {
	assignableRoleIds,
	DANGEROUS_ROLE_PERMISSIONS,
	roleProblem,
} from '../../src/core/role-safety.js';

describe('assignableRoleIds', () => {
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
});

describe('roleProblem', () => {
	const base = { id: 'r', position: 3, managed: false, permissions: 0n };
	const o = {
		guildId: 'g',
		botTopPosition: 5,
		callerTopPosition: 4,
		callerPermissions: null as bigint | null,
	};

	it('accepts a plain role below bot and caller', () => {
		expect(roleProblem(base, o)).toBeNull();
	});
	it('rejects @everyone and managed roles', () => {
		expect(roleProblem({ ...base, id: 'g' }, o)).toBe(
			"I can't manage this role.",
		);
		expect(roleProblem({ ...base, managed: true }, o)).toBe(
			"I can't manage this role.",
		);
	});
	it('rejects roles at or above the bot', () => {
		expect(roleProblem({ ...base, position: 5 }, o)).toBe(
			'This role is above my highest role.',
		);
	});
	it('rejects dangerous roles', () => {
		expect(
			roleProblem({ ...base, permissions: PermissionFlagsBits.ManageRoles }, o),
		).toBe("This role has dangerous permissions, so I won't manage it.");
	});
	it('rejects roles at or above the caller unless the caller check is skipped', () => {
		expect(roleProblem({ ...base, position: 4 }, o)).toBe(
			'This role is equal to or above your highest role.',
		);
		expect(
			roleProblem({ ...base, position: 4 }, { ...o, callerTopPosition: null }),
		).toBeNull();
	});

	it("rejects permissions the caller doesn't have", () => {
		const role = { ...base, permissions: PermissionFlagsBits.SendMessages };
		expect(roleProblem(role, { ...o, callerPermissions: 0n })).toBe(
			"This role has permissions you don't have.",
		);
		expect(
			roleProblem(role, {
				...o,
				callerPermissions:
					PermissionFlagsBits.SendMessages | PermissionFlagsBits.AddReactions,
			}),
		).toBeNull();
		expect(roleProblem(role, { ...o, callerPermissions: null })).toBeNull();
	});
	it('checks position before caller permissions', () => {
		expect(
			roleProblem(
				{ ...base, position: 4, permissions: PermissionFlagsBits.SendMessages },
				{ ...o, callerPermissions: 0n },
			),
		).toBe('This role is equal to or above your highest role.');
	});
});
