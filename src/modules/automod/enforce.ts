import {
	type Message,
	type OmitPartialGroupDMChannel,
	PermissionFlagsBits,
} from 'discord.js';
import { apiCode } from '../../core/api-errors.js';
import type { BotContext } from '../../core/module.js';
import { hasLevel } from '../../core/permissions.js';
import { getGuildConfig } from '../../db/guild-config.js';
import { createCase } from '../../db/mod-cases.js';
import {
	automodDmText,
	automodLogEmbed,
	createActivityTracker,
	createSanctionGate,
	detect,
	FILTER_LABELS,
} from './rules.js';
import { FILTERS, getSettings } from './store.js';

// One of each for the whole bot: keys include the guild id.
const tracker = createActivityTracker();
const gate = createSanctionGate();

export async function checkMessage(
	ctx: BotContext,
	input: OmitPartialGroupDMChannel<Message>,
	edited: boolean,
): Promise<void> {
	try {
		await run(ctx, input, edited);
	} catch (err) {
		ctx.logger.warn({ err, guildId: input.guildId }, 'AutoMod check failed');
	}
}

async function run(
	ctx: BotContext,
	input: OmitPartialGroupDMChannel<Message>,
	edited: boolean,
): Promise<void> {
	let message = input;
	if (message.partial) {
		message = (await message.fetch().catch(() => null)) as typeof input;
		if (!message) return;
	}
	if (
		message.author.bot ||
		message.webhookId ||
		message.system ||
		!message.inGuild()
	) {
		return;
	}
	const guild = message.guild;
	const settings = getSettings(ctx.db, guild.id);
	if (!FILTERS.some((f) => settings.rules[f].enabled)) return;
	const member =
		message.member ??
		(await guild.members.fetch(message.author.id).catch(() => null));
	if (!member) return;
	const config = getGuildConfig(ctx.db, guild.id);
	const roleIds = [...member.roles.cache.keys()];
	if (
		hasLevel(
			{
				roleIds,
				permissions: member.permissions.bitfield,
				isOwner: guild.ownerId === member.id,
			},
			config,
			'moderator',
		)
	) {
		return;
	}
	if (roleIds.some((r) => settings.exemptRoleIds.includes(r))) return;
	const channel = message.channel;
	const channelIds = [
		channel.id,
		channel.parentId,
		channel.isThread() ? channel.parent?.parentId : null,
	].filter((id): id is string => !!id);
	if (channelIds.some((id) => settings.exemptChannelIds.includes(id))) return;
	const key = `${guild.id}:${member.id}`;
	// Forwarded messages carry their text in snapshots, not in content.
	const content = [
		message.content,
		...message.messageSnapshots.map((snap) => snap.content ?? ''),
	]
		.filter(Boolean)
		.join('\n');
	const activity = edited ? null : tracker.record(key, content, Date.now());
	const filter = detect(
		settings,
		{
			content,
			mentionCount:
				message.mentions.users.size +
				message.mentions.roles.size +
				(message.mentions.everyone ? 1 : 0) -
				(replyPing(message) ? 1 : 0),
		},
		activity,
	);
	if (!filter) return;

	const problems: string[] = [];
	let deleted = true;
	const me = guild.members.me;
	if (
		me &&
		channel.permissionsFor(me)?.has(PermissionFlagsBits.ManageMessages)
	) {
		let gone = false;
		await message.delete().catch((err) => {
			if (apiCode(err) === 10008) gone = true;
			else {
				problems.push(DELETE_FAILED);
				deleted = false;
			}
		});
		if (gone) return;
	} else {
		problems.push(DELETE_FAILED);
		deleted = false;
	}

	const rule = settings.rules[filter];
	const reason = `AutoMod: ${FILTER_LABELS[filter]}`;
	let action: 'warn' | 'timeout' | 'delete-only' = 'delete-only';
	let caseNumber: number | null = null;
	if (rule.action !== 'delete' && gate.tryConsume(key, Date.now())) {
		action = rule.action;
		const timedOut = action === 'timeout';
		let proceed = true;
		if (timedOut && !member.moderatable) {
			problems.push(TIMEOUT_FAILED);
			proceed = false;
		}
		if (proceed) {
			const sanction = action;
			const sendDm = async () => {
				if (!config.dmOnSanction) return;
				await member
					.send(
						automodDmText(guild.name, filter, sanction, rule.timeoutSeconds),
					)
					.catch(() => undefined);
			};
			if (timedOut) {
				await member.timeout(rule.timeoutSeconds * 1000, reason).catch(() => {
					problems.push(TIMEOUT_FAILED);
					proceed = false;
				});
			}
			// A timeout DM only goes out once the timeout has succeeded.
			if (proceed) await sendDm();
		}
		if (!proceed) action = 'delete-only';
		else {
			caseNumber = createCase(ctx.db, {
				guildId: guild.id,
				type: action,
				targetId: member.id,
				moderatorId: ctx.client.user?.id ?? guild.client.application.id,
				reason,
				durationSeconds: timedOut ? rule.timeoutSeconds : null,
			}).caseNumber;
		}
	}

	if (problems.length > 0) {
		ctx.logger.warn(
			{ guildId: guild.id, userId: member.id, filter, problems },
			'AutoMod could not fully act',
		);
	}
	if (!config.modLogChannelId) return;
	const logChannel = guild.channels.cache.get(config.modLogChannelId);
	if (!logChannel?.isTextBased()) return;
	const base = {
		userId: member.id,
		deleted,
		channelId: channel.id,
		filter,
		content,
		caseNumber,
		problems,
	};
	const embed = automodLogEmbed(
		action === 'timeout'
			? { ...base, action, timeoutSeconds: rule.timeoutSeconds }
			: { ...base, action },
	);
	await logChannel
		.send({ embeds: [embed], allowedMentions: { parse: [] } })
		.catch((err) =>
			ctx.logger.warn({ err, guildId: guild.id }, 'AutoMod log failed'),
		);
}

// A reply that pings its author adds that user to mentions; it is not typed by the sender.
function replyPing(message: Message): boolean {
	const id = message.mentions.repliedUser?.id;
	return (
		!!id &&
		message.mentions.users.has(id) &&
		!message.content.includes(`<@${id}>`) &&
		!message.content.includes(`<@!${id}>`)
	);
}

const DELETE_FAILED = 'Could not delete the message.';
const TIMEOUT_FAILED = 'Could not time out this member.';
