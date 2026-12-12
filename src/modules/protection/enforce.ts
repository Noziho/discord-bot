import {
	AuditLogEvent,
	EmbedBuilder,
	type Guild,
	type GuildAuditLogsEntry,
	type GuildMember,
	type MessageCreateOptions,
} from 'discord.js';
import type { BotContext } from '../../core/module.js';
import { markRaid } from '../../core/raid-state.js';
import { getGuildConfig } from '../../db/guild-config.js';
import {
	botBlockText,
	createNukeTracker,
	createRaidTracker,
	isExempt,
	isTooYoung,
	type NukeKind,
	nukeAlertText,
	RAID_MODE_MS,
	RAID_TIMEOUT_MS,
	raidAlertText,
	youngAccountText,
} from './rules.js';
import { getProtection, type RaidAction } from './store.js';

// One of each for the whole bot: keys include the guild id.
const raidTracker = createRaidTracker();
const nukeTracker = createNukeTracker();

const NUKE_KINDS: Partial<Record<AuditLogEvent, NukeKind>> = {
	[AuditLogEvent.ChannelDelete]: 'channelDelete',
	[AuditLogEvent.RoleDelete]: 'roleDelete',
	[AuditLogEvent.MemberBanAdd]: 'ban',
};

async function sendLog(
	ctx: BotContext,
	guild: Guild,
	options: MessageCreateOptions,
	alertText?: string,
): Promise<void> {
	const { modLogChannelId } = getGuildConfig(ctx.db, guild.id);
	const channel = modLogChannelId
		? guild.channels.cache.get(modLogChannelId)
		: undefined;
	if (!channel?.isTextBased()) {
		// An alert must not be lost silently when there is nowhere to post it.
		if (alertText) {
			ctx.logger.warn(
				{ guildId: guild.id, alert: alertText },
				'Protection alert',
			);
		}
		return;
	}
	await channel
		.send(options)
		.catch((err) =>
			ctx.logger.warn({ err, guildId: guild.id }, 'Protection log failed'),
		);
}

const embedOf = (text: string) => new EmbedBuilder().setDescription(text);

async function applyRaidAction(
	action: RaidAction,
	members: GuildMember[],
): Promise<number> {
	let failures = 0;
	for (const member of members) {
		try {
			if (action === 'timeout') {
				if (!member.moderatable) throw new Error('not moderatable');
				await member.timeout(RAID_TIMEOUT_MS, 'Protection: raid');
			} else {
				if (!member.kickable) throw new Error('not kickable');
				await member.kick('Protection: raid');
			}
		} catch {
			failures++;
		}
	}
	return failures;
}

export async function onMemberJoin(
	ctx: BotContext,
	member: GuildMember,
): Promise<void> {
	try {
		if (member.user.bot) return;
		const guild = member.guild;
		const settings = getProtection(ctx.db, guild.id);
		const now = Date.now();

		if (
			isTooYoung(
				member.user.createdAt,
				settings.minAccountAgeDays,
				new Date(now),
			)
		) {
			const kicked = member.kickable
				? await member
						.kick('Protection: account too young')
						.then(() => true)
						.catch(() => false)
				: false;
			if (!kicked) {
				ctx.logger.warn(
					{ guildId: guild.id, userId: member.id },
					'Protection could not kick a young account',
				);
			}
			await sendLog(ctx, guild, {
				embeds: [
					embedOf(
						youngAccountText(member.id, settings.minAccountAgeDays, kicked),
					),
				],
				allowedMentions: { parse: [] },
			});
			return;
		}

		if (!settings.antiraidEnabled) return;
		const result = raidTracker.join(guild.id, member.id, now);
		if (result.action === 'none') return;
		if (result.action === 'raid') {
			const failures = await applyRaidAction(settings.raidAction, [member]);
			if (failures > 0) {
				ctx.logger.warn(
					{ guildId: guild.id, failures },
					'Protection could not act on a raid joiner',
				);
			}
			return;
		}

		// The same user can appear twice after rejoining.
		markRaid(guild.id, now + RAID_MODE_MS);
		const ids = [...new Set(result.userIds)];
		const config = getGuildConfig(ctx.db, guild.id);
		const staffRoles = [
			...new Set([...config.modRoleIds, ...config.adminRoleIds]),
		];
		const alert = raidAlertText(staffRoles, settings.raidAction, ids.length);
		await sendLog(
			ctx,
			guild,
			{ content: alert, allowedMentions: { roles: staffRoles } },
			alert,
		);
		const members: GuildMember[] = [];
		for (const id of ids) {
			const m = await guild.members.fetch(id).catch(() => null);
			if (m) members.push(m);
		}
		const failures = await applyRaidAction(settings.raidAction, members);
		if (failures > 0) {
			ctx.logger.warn(
				{ guildId: guild.id, failures, total: members.length },
				'Protection could not act on some raid joiners',
			);
		}
	} catch (err) {
		ctx.logger.warn(
			{ err, guildId: member.guild.id },
			'Protection join failed',
		);
	}
}

export async function onAuditEntry(
	ctx: BotContext,
	entry: GuildAuditLogsEntry,
	guild: Guild,
): Promise<void> {
	try {
		const { executorId, targetId } = entry;
		if (!executorId || !targetId) return;
		const isBotAdd = entry.action === AuditLogEvent.BotAdd;
		const kind = NUKE_KINDS[entry.action];
		if (!isBotAdd && !kind) return;
		const settings = getProtection(ctx.db, guild.id);
		const botId = guild.members.me?.id ?? ctx.client.user?.id;
		if (!botId) return;
		const exempt = isExempt(settings, guild.ownerId, botId, executorId);

		if (isBotAdd) {
			if (!settings.botblockEnabled || exempt || targetId === botId) return;
			const target = await guild.members.fetch(targetId).catch(() => null);
			const kicked = target?.kickable
				? await target
						.kick('Protection: bot added by an untrusted member')
						.then(() => true)
						.catch(() => false)
				: false;
			if (!kicked) {
				ctx.logger.warn(
					{ guildId: guild.id, botId: targetId },
					'Protection could not kick an added bot',
				);
			}
			const alert = botBlockText(targetId, executorId, kicked);
			await sendLog(
				ctx,
				guild,
				{ embeds: [embedOf(alert)], allowedMentions: { parse: [] } },
				alert,
			);
			return;
		}

		if (!kind || !settings.antinukeEnabled || exempt) return;
		if (!nukeTracker.record(guild.id, executorId, kind, entry.createdTimestamp))
			return;

		const problems: string[] = [];
		let action: 'stripped' | 'kicked' = 'stripped';
		const executor = await guild.members.fetch(executorId).catch(() => null);
		if (!executor) {
			problems.push('They already left the server.');
		} else if (executor.user.bot) {
			action = 'kicked';
			const ok = executor.kickable
				? await executor
						.kick('Protection: anti-nuke')
						.then(() => true)
						.catch(() => false)
				: false;
			if (!ok) problems.push('Could not kick it.');
		} else {
			const myPosition = guild.members.me?.roles.highest.position ?? 0;
			const keep = executor.roles.cache.filter(
				(r) => r.id !== guild.id && (r.managed || r.position >= myPosition),
			);
			// `size - 1` excludes @everyone, which is always in the cache.
			if (keep.size >= executor.roles.cache.size - 1) {
				problems.push('Could not remove their roles.');
			} else {
				await executor.roles.set(keep, 'Protection: anti-nuke').catch(() => {
					problems.push('Could not remove their roles.');
				});
			}
			const above = keep.filter((r) => !r.managed);
			if (above.size > 0) {
				problems.push(
					`Could not remove roles above mine: ${above.map((r) => `<@&${r.id}>`).join(', ')}.`,
				);
			}
		}
		if (problems.length > 0) {
			ctx.logger.warn(
				{ guildId: guild.id, executorId, problems },
				'Protection could not fully act',
			);
		}

		const text = nukeAlertText(
			executorId,
			kind,
			problems.length > 0 ? 'failed' : action,
			problems,
		);
		try {
			const owner = await guild.fetchOwner();
			await owner.send({ content: text, allowedMentions: { parse: [] } });
		} catch {
			// The owner may have DMs closed.
		}
		await sendLog(
			ctx,
			guild,
			{ embeds: [embedOf(text)], allowedMentions: { parse: [] } },
			text,
		);
	} catch (err) {
		ctx.logger.warn({ err, guildId: guild.id }, 'Protection audit failed');
	}
}
