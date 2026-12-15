import { PermissionFlagsBits } from 'discord.js';
import type { GuildConfig } from '../db/guild-config.js';

export type PermissionLevel = 'everyone' | 'moderator' | 'admin' | 'native';

export type Actor = {
	roleIds: string[];
	permissions: bigint;
	isOwner: boolean;
};

export function hasLevel(
	actor: Actor,
	config: Pick<GuildConfig, 'modRoleIds' | 'adminRoleIds'>,
	level: PermissionLevel,
	nativePermission?: bigint,
): boolean {
	if (level === 'everyone') return true;
	if (actor.isOwner) return true;
	if ((actor.permissions & PermissionFlagsBits.Administrator) !== 0n)
		return true;
	if (
		nativePermission !== undefined &&
		(actor.permissions & nativePermission) === nativePermission
	)
		return true;
	// 'native': reserved to owner, Administrator or the native permission.
	if (level === 'native') return false;
	const isAdmin = actor.roleIds.some((r) => config.adminRoleIds.includes(r));
	if (level === 'admin') return isAdmin;
	return isAdmin || actor.roleIds.some((r) => config.modRoleIds.includes(r));
}

export type HierarchyInput = {
	actorId: string;
	actorTopPosition: number;
	actorIsOwner: boolean;
	targetId: string;
	targetTopPosition: number;
	ownerId: string;
	botTopPosition: number;
};

export type HierarchyFailure =
	| 'self'
	| 'owner'
	| 'actor_too_low'
	| 'bot_too_low';

export function checkHierarchy(
	i: HierarchyInput,
): { ok: true } | { ok: false; reason: HierarchyFailure } {
	if (i.targetId === i.actorId) return { ok: false, reason: 'self' };
	if (i.targetId === i.ownerId) return { ok: false, reason: 'owner' };
	if (!i.actorIsOwner && i.actorTopPosition <= i.targetTopPosition)
		return { ok: false, reason: 'actor_too_low' };
	if (i.botTopPosition <= i.targetTopPosition)
		return { ok: false, reason: 'bot_too_low' };
	return { ok: true };
}

export function hierarchyMessage(reason: HierarchyFailure): string {
	switch (reason) {
		case 'self':
			return "You can't sanction yourself.";
		case 'owner':
			return "You can't sanction the server owner.";
		case 'actor_too_low':
			return 'This member has a role equal to or higher than yours.';
		case 'bot_too_low':
			return 'My role is too low to sanction this member.';
	}
}

export const COMMAND_ACCESS: Record<
	string,
	{ level: PermissionLevel; native?: bigint }
> = {
	warn: { level: 'moderator', native: PermissionFlagsBits.ModerateMembers },
	warnings: { level: 'moderator', native: PermissionFlagsBits.ModerateMembers },
	unwarn: { level: 'moderator', native: PermissionFlagsBits.ModerateMembers },
	timeout: { level: 'moderator', native: PermissionFlagsBits.ModerateMembers },
	untimeout: {
		level: 'moderator',
		native: PermissionFlagsBits.ModerateMembers,
	},
	clear: { level: 'moderator', native: PermissionFlagsBits.ManageMessages },
	kick: { level: 'admin', native: PermissionFlagsBits.KickMembers },
	ban: { level: 'admin', native: PermissionFlagsBits.BanMembers },
	unban: { level: 'admin', native: PermissionFlagsBits.BanMembers },
	config: { level: 'native', native: PermissionFlagsBits.ManageGuild },
	embed: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	welcome: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	goodbye: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	boost: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	roles: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	tickets: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	ticket: { level: 'everyone' },
	giveaway: { level: 'moderator' },
	application: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	automod: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	protection: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	backup: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	levels: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	xp: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	rank: { level: 'everyone' },
	top: { level: 'everyone' },
	stats: { level: 'everyone' },
	game: { level: 'everyone' },
	color: { level: 'moderator', native: PermissionFlagsBits.ManageRoles },
	'color palette': {
		level: 'admin',
		native: PermissionFlagsBits.ManageGuild,
	},
	voice: { level: 'everyone' },
	'voice hub': {
		level: 'admin',
		native: PermissionFlagsBits.ManageGuild,
	},
	'voice kick': {
		level: 'moderator',
		native: PermissionFlagsBits.MoveMembers,
	},
	counter: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	automation: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	autoresponse: { level: 'admin', native: PermissionFlagsBits.ManageGuild },
	report: { level: 'moderator', native: PermissionFlagsBits.ModerateMembers },
	user: { level: 'everyone' },
	avatar: { level: 'everyone' },
	server: { level: 'everyone' },
	ping: { level: 'everyone' },
	botinfo: { level: 'everyone' },
};
