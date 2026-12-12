import type { Guild, GuildMember, Message } from 'discord.js';
import { assignableIn } from '../../core/assignable-roles.js';
import type { BotContext } from '../../core/module.js';
import { hasLevel } from '../../core/permissions.js';
import { fillVariables } from '../../core/text.js';
import { getGuildConfig } from '../../db/guild-config.js';
import { createCase } from '../../db/mod-cases.js';
import {
	type Action,
	conditionsMet,
	createRunGate,
	type Facts,
	type Trigger,
} from './rules.js';
import { enabledFor } from './store.js';

// In memory: reset on restart.
const runGate = createRunGate();

export type RunInput = {
	guild: Guild;
	member: GuildMember;
	facts: Facts;
	message?: Message;
	triggerRoleId?: string;
};

async function runAction(
	ctx: BotContext,
	name: string,
	a: Action,
	input: RunInput,
): Promise<void> {
	const { guild, member } = input;
	const reason = `Automation: ${name}`;
	const text = (t: string) =>
		fillVariables(t, { userId: member.id, server: guild.name });
	const allowedMentions = { parse: [], users: [member.id] } as const;
	switch (a.type) {
		case 'send': {
			const ch = guild.channels.cache.get(a.channelId);
			if (!ch?.isTextBased()) throw new Error('Channel missing or not text');
			await ch.send({ content: text(a.text), allowedMentions });
			return;
		}
		case 'dm':
			await member.send({ content: text(a.text), allowedMentions });
			return;
		case 'add-role':
		case 'remove-role': {
			const me = guild.members.me ?? (await guild.members.fetchMe());
			const ok = assignableIn(guild, me, [a.roleId]);
			if (ok.length === 0) throw new Error('Role is no longer assignable');
			if (a.type === 'add-role') await member.roles.add(a.roleId, reason);
			else await member.roles.remove(a.roleId, reason);
			return;
		}
		case 'react':
			await input.message?.react(a.emoji);
			return;
		case 'delete':
			await input.message?.delete();
			return;
		case 'timeout':
			if (
				hasLevel(
					{
						roleIds: [...member.roles.cache.keys()],
						permissions: member.permissions.bitfield,
						isOwner: guild.ownerId === member.id,
					},
					getGuildConfig(ctx.db, guild.id),
					'moderator',
				)
			) {
				ctx.logger.warn(
					{ guildId: guild.id, automation: name },
					'Automation timeout skipped: staff member',
				);
				return;
			}
			if (!member.moderatable) throw new Error('Member is not moderatable');
			await member.timeout(a.seconds * 1000, reason);
			createCase(ctx.db, {
				guildId: guild.id,
				type: 'timeout',
				targetId: member.id,
				moderatorId: ctx.client.user?.id ?? guild.client.application.id,
				reason,
				durationSeconds: a.seconds,
			});
			return;
	}
}

/** Never throws: each action has its own try and a warning. */
export async function runAutomations(
	ctx: BotContext,
	trigger: Trigger,
	input: RunInput,
): Promise<void> {
	try {
		for (const row of enabledFor(ctx.db, input.guild.id, trigger)) {
			if (
				(trigger === 'role-added' || trigger === 'role-removed') &&
				row.triggerRoleId !== input.triggerRoleId
			) {
				continue;
			}
			if (!conditionsMet(row.conditions, input.facts)) continue;
			if (!runGate.tryRun(row.id, input.member.id, Date.now())) continue;
			for (const a of row.actions) {
				try {
					await runAction(ctx, row.name, a, input);
				} catch (err) {
					ctx.logger.warn(
						{
							err,
							guildId: input.guild.id,
							automation: row.name,
							action: a.type,
						},
						'Automation action failed',
					);
				}
			}
		}
	} catch (err) {
		ctx.logger.warn({ err }, 'Automation run failed');
	}
}
