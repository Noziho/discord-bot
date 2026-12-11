import {
	type ChatInputCommandInteraction,
	type Guild,
	PermissionFlagsBits,
	type Role,
} from 'discord.js';
import { UserError } from './errors.js';
import { roleProblem } from './role-safety.js';

/** Shared checks before the bot hands a role out (panels, reactions, level rewards). */
export async function checkRoleForSetup(
	i: ChatInputCommandInteraction,
	guild: Guild,
): Promise<Role> {
	const me = guild.members.me ?? (await guild.members.fetchMe());
	if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
		throw new UserError('I need the Manage Roles permission.');
	}
	const picked = i.options.getRole('role', true);
	const role =
		guild.roles.cache.get(picked.id) ?? (await guild.roles.fetch(picked.id));
	if (!role) throw new UserError("I can't manage this role.");
	const unrestricted = guild.ownerId === i.user.id;
	const caller = unrestricted ? null : await guild.members.fetch(i.user.id);
	const isAdmin =
		caller?.permissions.has(PermissionFlagsBits.Administrator) ?? true;
	const problem = roleProblem(
		{
			id: role.id,
			position: role.position,
			managed: role.managed,
			permissions: role.permissions.bitfield,
		},
		{
			guildId: guild.id,
			botTopPosition: me.roles.highest.position,
			callerTopPosition: caller ? caller.roles.highest.position : null,
			callerPermissions:
				caller && !isAdmin ? caller.permissions.bitfield : null,
		},
	);
	if (problem) throw new UserError(problem);
	return role;
}
