import { type Guild, PermissionFlagsBits } from 'discord.js';
import type { BotContext, EventHandler } from '../../core/module.js';
import {
	type GreetingConfig,
	getGreetingConfig,
} from '../../db/greeting-config.js';
import {
	assignableRoleIds,
	autoroleTiming,
	buildGreeting,
	type GreetingKind,
	isNewBoost,
} from './greeting.js';
import { renderTemplate } from './template.js';

type Person = { id: string; username: string; avatarUrl: string };

function target(guild: Guild, p: Person) {
	return {
		userId: p.id,
		username: p.username,
		server: guild.name,
		count: guild.memberCount,
		avatarUrl: p.avatarUrl,
	};
}

async function sendGreeting(
	guild: Guild,
	kind: GreetingKind,
	cfg: GreetingConfig,
	channelId: string,
	p: Person,
): Promise<void> {
	const channel = await guild.channels.fetch(channelId).catch(() => null);
	if (!channel?.isTextBased() || !('send' in channel)) return;
	const payload = await buildGreeting(kind, cfg, target(guild, p));
	await channel.send(payload);
}

async function giveAutoroles(
	guild: Guild,
	memberId: string,
	roleIds: string[],
): Promise<void> {
	const me = guild.members.me;
	if (!me || roleIds.length === 0) return;
	if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) return;
	const roles = new Map(
		[...guild.roles.cache.values()].map((r) => [
			r.id,
			{ position: r.position, managed: r.managed },
		]),
	);
	const ids = assignableRoleIds(
		roleIds,
		roles,
		me.roles.highest.position,
		guild.id,
	);
	if (ids.length === 0) return;
	const member = await guild.members.fetch(memberId);
	await member.roles.add(ids, 'Auto role');
}

async function guarded(
	ctx: BotContext,
	guildId: string,
	what: string,
	fn: () => Promise<void>,
): Promise<void> {
	try {
		await fn();
	} catch (err) {
		ctx.logger.warn({ err, guildId }, what);
	}
}

export const welcomeEvents: EventHandler[] = [
	{
		event: 'guildMemberAdd',
		async execute(ctx, member) {
			if (member.user.bot) return;
			const guild = member.guild;
			const cfg = getGreetingConfig(ctx.db, guild.id);
			const p: Person = {
				id: member.id,
				username: member.user.username,
				avatarUrl: member.user.displayAvatarURL({
					extension: 'png',
					size: 256,
				}),
			};
			if (cfg.welcomeChannelId) {
				const channelId = cfg.welcomeChannelId;
				await guarded(ctx, guild.id, 'Failed to send welcome message', () =>
					sendGreeting(guild, 'welcome', cfg, channelId, p),
				);
			}
			if (cfg.welcomeDm) {
				const text = renderTemplate(cfg.welcomeDm, target(guild, p));
				// Closed DMs are expected: ignore silently.
				await member
					.send({ content: text, allowedMentions: { users: [member.id] } })
					.catch(() => undefined);
			}
			if (autoroleTiming(member) === 'now') {
				await guarded(ctx, guild.id, 'Failed to assign auto roles', () =>
					giveAutoroles(guild, member.id, cfg.autoroleIds),
				);
			}
		},
	},
	{
		event: 'guildMemberUpdate',
		async execute(ctx, before, after) {
			if (after.user.bot) return;
			const guild = after.guild;
			if (!before.partial && before.pending === true && !after.pending) {
				await guarded(ctx, guild.id, 'Failed to assign auto roles', () =>
					giveAutoroles(
						guild,
						after.id,
						getGreetingConfig(ctx.db, guild.id).autoroleIds,
					),
				);
			}
			const oldBoost = before.partial ? undefined : before.premiumSince;
			if (isNewBoost(oldBoost, after.premiumSince)) {
				await guarded(
					ctx,
					guild.id,
					'Failed to send boost message',
					async () => {
						const cfg = getGreetingConfig(ctx.db, guild.id);
						if (!cfg.boostChannelId) return;
						await sendGreeting(guild, 'boost', cfg, cfg.boostChannelId, {
							id: after.id,
							username: after.user.username,
							avatarUrl: after.user.displayAvatarURL({
								extension: 'png',
								size: 256,
							}),
						});
					},
				);
			}
		},
	},
	{
		event: 'guildMemberRemove',
		async execute(ctx, member) {
			if (member.user.bot) return;
			const guild = member.guild;
			await guarded(
				ctx,
				guild.id,
				'Failed to send goodbye message',
				async () => {
					const cfg = getGreetingConfig(ctx.db, guild.id);
					if (!cfg.goodbyeChannelId) return;
					await sendGreeting(guild, 'goodbye', cfg, cfg.goodbyeChannelId, {
						id: member.user.id,
						username: member.user.username,
						avatarUrl: member.user.displayAvatarURL({
							extension: 'png',
							size: 256,
						}),
					});
				},
			);
		},
	},
];
