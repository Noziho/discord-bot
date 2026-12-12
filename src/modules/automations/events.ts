import type { Guild, GuildMember } from 'discord.js';
import { reactionKey } from '../../core/emoji.js';
import type { BotContext, EventHandler } from '../../core/module.js';
import { runAutomations } from './engine.js';
import type { Facts, Trigger } from './rules.js';
import { enabledFor, guildsWithRoleTriggers } from './store.js';

const facts = (member: GuildMember, o: Partial<Facts> = {}): Facts => ({
	channelId: null,
	roleIds: new Set(member.roles.cache.keys()),
	content: null,
	emojiKey: null,
	...o,
});

async function guarded(
	ctx: BotContext,
	fn: () => Promise<void>,
): Promise<void> {
	try {
		await fn();
	} catch (err) {
		ctx.logger.warn({ err }, 'Automation event failed');
	}
}

export const automationsEvents: EventHandler[] = [
	{
		// Role triggers need every member cached to see their role changes.
		event: 'clientReady',
		async execute(ctx, client) {
			for (const id of guildsWithRoleTriggers(ctx.db)) {
				const guild = client.guilds.cache.get(id);
				if (!guild) continue;
				try {
					await guild.members.fetch();
				} catch (err) {
					ctx.logger.warn({ err, guildId: id }, 'Member fetch failed');
				}
			}
		},
	},
	{
		event: 'messageCreate',
		async execute(ctx, message) {
			if (
				!message.inGuild() ||
				message.author.bot ||
				message.webhookId ||
				message.system ||
				!message.member
			) {
				return;
			}
			const member = message.member;
			await guarded(ctx, () =>
				runAutomations(ctx, 'message', {
					guild: message.guild,
					member,
					message,
					facts: facts(member, {
						channelId: message.channelId,
						content: message.content,
					}),
				}),
			);
		},
	},
	{
		event: 'messageReactionAdd',
		async execute(ctx, partialReaction, partialUser) {
			await guarded(ctx, async () => {
				const guildId = partialReaction.message.guildId;
				if (!guildId || enabledFor(ctx.db, guildId, 'reaction').length === 0) {
					return;
				}
				const reaction = partialReaction.partial
					? await partialReaction.fetch()
					: partialReaction;
				const user = partialUser.partial
					? await partialUser.fetch()
					: partialUser;
				if (user.bot) return;
				const message = reaction.message.partial
					? await reaction.message.fetch()
					: reaction.message;
				if (!message.inGuild()) return;
				const member = await message.guild.members.fetch(user.id);
				await runAutomations(ctx, 'reaction', {
					guild: message.guild,
					member,
					message,
					facts: facts(member, {
						channelId: message.channelId,
						emojiKey: reactionKey(reaction.emoji),
					}),
				});
			});
		},
	},
	{
		event: 'guildMemberUpdate',
		async execute(ctx, oldMember, newMember) {
			// A partial old member has no known previous roles.
			if (oldMember.partial || newMember.user.bot) return;
			const run = (trigger: Trigger, roleId: string) =>
				guarded(ctx, () =>
					runAutomations(ctx, trigger, {
						guild: newMember.guild,
						member: newMember,
						triggerRoleId: roleId,
						facts: facts(newMember),
					}),
				);
			for (const id of newMember.roles.cache.keys()) {
				if (!oldMember.roles.cache.has(id)) await run('role-added', id);
			}
			for (const id of oldMember.roles.cache.keys()) {
				if (!newMember.roles.cache.has(id)) await run('role-removed', id);
			}
		},
	},
	{
		event: 'voiceStateUpdate',
		async execute(ctx, oldState, newState) {
			const member = newState.member ?? oldState.member;
			if (!member || member.user.bot) return;
			if (oldState.channelId === newState.channelId) return;
			const run = (trigger: Trigger, guild: Guild, channelId: string) =>
				guarded(ctx, () =>
					runAutomations(ctx, trigger, {
						guild,
						member,
						facts: facts(member, { channelId }),
					}),
				);
			if (oldState.channelId) {
				await run('voice-leave', oldState.guild, oldState.channelId);
			}
			if (newState.channelId) {
				await run('voice-join', newState.guild, newState.channelId);
			}
		},
	},
	{
		event: 'guildMemberAdd',
		async execute(ctx, member) {
			if (member.user.bot) return;
			await guarded(ctx, () =>
				runAutomations(ctx, 'member-join', {
					guild: member.guild,
					member,
					facts: facts(member),
				}),
			);
		},
	},
];
