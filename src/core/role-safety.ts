import { PermissionFlagsBits } from 'discord.js';

/** Permissions that must never be handed out automatically to members. */
export const DANGEROUS_ROLE_PERMISSIONS =
	PermissionFlagsBits.Administrator |
	PermissionFlagsBits.BanMembers |
	PermissionFlagsBits.KickMembers |
	PermissionFlagsBits.ManageGuild |
	PermissionFlagsBits.ManageRoles |
	PermissionFlagsBits.ManageChannels |
	PermissionFlagsBits.ManageWebhooks |
	PermissionFlagsBits.ModerateMembers |
	PermissionFlagsBits.MentionEveryone;

/** Setup refusal: the caller may not hand out permissions they lack. */
export const NOT_YOUR_PERMISSIONS = "This role has permissions you don't have.";

export type RoleFacts = {
	id: string;
	position: number;
	managed: boolean;
	permissions: bigint;
};

/** Keeps, in order, the roles the bot can actually grant. */
export function assignableRoleIds(
	roleIds: string[],
	roles: Map<string, Omit<RoleFacts, 'id'>>,
	botTopPosition: number,
	guildId: string,
): string[] {
	return roleIds.filter((id) => {
		if (id === guildId) return false;
		const role = roles.get(id);
		return (
			!!role &&
			!role.managed &&
			role.position < botTopPosition &&
			(role.permissions & DANGEROUS_ROLE_PERMISSIONS) === 0n
		);
	});
}

/**
 * Why a role cannot be managed, or null when it can. A null callerTopPosition
 * means the caller is the owner or the check is a click (no caller comparison).
 */
export function roleProblem(
	role: RoleFacts,
	o: {
		guildId: string;
		botTopPosition: number;
		callerTopPosition: number | null;
		/** Caller's guild permissions; null for the owner, an admin or a click. */
		callerPermissions: bigint | null;
	},
): string | null {
	if (role.id === o.guildId || role.managed) return "I can't manage this role.";
	if (role.position >= o.botTopPosition) {
		return 'This role is above my highest role.';
	}
	if ((role.permissions & DANGEROUS_ROLE_PERMISSIONS) !== 0n) {
		return "This role has dangerous permissions, so I won't manage it.";
	}
	if (o.callerTopPosition !== null && role.position >= o.callerTopPosition) {
		return 'This role is equal to or above your highest role.';
	}
	if (
		o.callerPermissions !== null &&
		(role.permissions & ~o.callerPermissions) !== 0n
	) {
		return NOT_YOUR_PERMISSIONS;
	}
	return null;
}
