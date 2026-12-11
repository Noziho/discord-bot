import type { Guild, GuildMember } from 'discord.js';
import { assignableRoleIds } from '../../core/role-safety.js';

/** Keeps the roles the bot can grant right now, using live role data. */
export function assignableIn(
	guild: Guild,
	me: GuildMember,
	roleIds: string[],
): string[] {
	return assignableRoleIds(
		roleIds,
		new Map(
			guild.roles.cache.map((r) => [
				r.id,
				{
					position: r.position,
					managed: r.managed,
					permissions: r.permissions.bitfield,
				},
			]),
		),
		me.roles.highest.position,
		guild.id,
	);
}
