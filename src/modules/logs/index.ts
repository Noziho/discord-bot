import type {
	EmbedBuilder,
	GuildChannel,
	GuildMember,
	PartialGuildMember,
	Role,
} from 'discord.js';
import { consumeBotAction } from '../../core/bot-actions.js';
import type { BotContext, EventHandler, Module } from '../../core/module.js';
import { getGuildConfig } from '../../db/guild-config.js';
import {
	banChanged,
	channelChanged,
	memberJoined,
	memberLeft,
	memberRolesChanged,
	messageDeleted,
	messageEdited,
	nicknameChanged,
	roleChanged,
} from './format.js';

// Le ban via le bot est marqué APRES la réponse de l'API, alors que
// GUILD_BAN_ADD peut arriver avant : on attend un peu avant de consommer.
const BAN_RACE_DELAY_MS = 2000;
export const timing = {
	wait: (ms: number): Promise<void> =>
		new Promise((resolve) => setTimeout(resolve, ms)),
};

async function sendLog(
	ctx: BotContext,
	guildId: string,
	embed: EmbedBuilder,
): Promise<void> {
	try {
		const { logChannelId } = getGuildConfig(ctx.db, guildId);
		if (!logChannelId) return;
		const channel =
			ctx.client.channels.cache.get(logChannelId) ??
			(await ctx.client.channels.fetch(logChannelId));
		if (!channel?.isTextBased() || !('send' in channel)) return;
		await channel.send({ embeds: [embed] });
	} catch (error) {
		ctx.logger.warn({ err: error, guildId }, 'Failed to send log message');
	}
}

const hasLogChannel = (ctx: BotContext, guildId: string) =>
	getGuildConfig(ctx.db, guildId).logChannelId !== null;

const userRef = (u: { tag: string; id: string }) => ({ tag: u.tag, id: u.id });

function diffRole(a: Role, b: Role): string[] {
	const changes: string[] = [];
	if (a.name !== b.name) changes.push(`Name: ${a.name} → ${b.name}`);
	if (a.hexColor !== b.hexColor)
		changes.push(`Color: ${a.hexColor} → ${b.hexColor}`);
	if (a.hoist !== b.hoist) changes.push(`Hoisted: ${a.hoist} → ${b.hoist}`);
	if (a.mentionable !== b.mentionable)
		changes.push(`Mentionable: ${a.mentionable} → ${b.mentionable}`);
	if (a.permissions.bitfield !== b.permissions.bitfield)
		changes.push('Permissions changed');
	return changes;
}

function diffChannel(a: GuildChannel, b: GuildChannel): string[] {
	const changes: string[] = [];
	if (a.name !== b.name) changes.push(`Name: ${a.name} → ${b.name}`);
	if (a.parentId !== b.parentId)
		changes.push(
			`Category: ${a.parentId ? `<#${a.parentId}>` : 'none'} → ${b.parentId ? `<#${b.parentId}>` : 'none'}`,
		);
	const ta = 'topic' in a ? (a.topic as string | null) : null;
	const tb = 'topic' in b ? (b.topic as string | null) : null;
	if (ta !== tb) changes.push(`Topic: ${ta ?? 'none'} → ${tb ?? 'none'}`);
	if ('nsfw' in a && 'nsfw' in b && a.nsfw !== b.nsfw)
		changes.push(`NSFW: ${a.nsfw} → ${b.nsfw}`);
	if (
		'rateLimitPerUser' in a &&
		'rateLimitPerUser' in b &&
		a.rateLimitPerUser !== b.rateLimitPerUser
	)
		changes.push(
			`Slowmode: ${a.rateLimitPerUser ?? 0}s → ${b.rateLimitPerUser ?? 0}s`,
		);
	return changes;
}

const isGuildChannel = (c: unknown): c is GuildChannel =>
	typeof c === 'object' && c !== null && 'guild' in c;

const memberTag = (m: GuildMember | PartialGuildMember) => m.user.tag;

const events: EventHandler[] = [
	{
		event: 'messageDelete',
		async execute(ctx, message) {
			if (!message.guildId || message.author?.bot) return;
			await sendLog(
				ctx,
				message.guildId,
				messageDeleted({
					authorTag: message.author?.tag ?? null,
					authorId: message.author?.id ?? null,
					channelId: message.channelId,
					content: message.content ?? null,
					attachmentCount: message.attachments?.size ?? 0,
				}),
			);
		},
	},
	{
		event: 'messageUpdate',
		async execute(ctx, before, after) {
			if (!after.guildId || after.author?.bot || before.author?.bot) return;
			if (after.content === null || after.content === undefined) return;
			if (before.content !== null && before.content === after.content) return;
			await sendLog(
				ctx,
				after.guildId,
				messageEdited({
					authorTag: after.author?.tag ?? before.author?.tag ?? null,
					authorId: after.author?.id ?? before.author?.id ?? null,
					channelId: after.channelId,
					url: after.url,
					before: before.content ?? null,
					after: after.content,
				}),
			);
		},
	},
	{
		event: 'guildMemberAdd',
		async execute(ctx, member) {
			await sendLog(
				ctx,
				member.guild.id,
				memberJoined(
					{ ...userRef(member.user), createdAt: member.user.createdAt },
					new Date(),
				),
			);
		},
	},
	{
		event: 'guildMemberRemove',
		async execute(ctx, member) {
			await sendLog(
				ctx,
				member.guild.id,
				memberLeft({
					...userRef(member.user),
					roleIds: [...member.roles.cache.keys()].filter(
						(id) => id !== member.guild.id,
					),
				}),
			);
		},
	},
	{
		event: 'guildBanAdd',
		async execute(ctx, ban) {
			const guildId = ban.guild.id;
			if (!hasLogChannel(ctx, guildId)) return;
			await timing.wait(BAN_RACE_DELAY_MS);
			const viaBot = consumeBotAction(guildId, ban.user.id, 'ban');
			await sendLog(ctx, guildId, banChanged('ban', userRef(ban.user), viaBot));
		},
	},
	{
		event: 'guildBanRemove',
		async execute(ctx, ban) {
			const guildId = ban.guild.id;
			if (!hasLogChannel(ctx, guildId)) return;
			await timing.wait(BAN_RACE_DELAY_MS);
			const viaBot = consumeBotAction(guildId, ban.user.id, 'unban');
			await sendLog(
				ctx,
				guildId,
				banChanged('unban', userRef(ban.user), viaBot),
			);
		},
	},
	{
		event: 'roleCreate',
		async execute(ctx, role) {
			await sendLog(ctx, role.guild.id, roleChanged('create', role, []));
		},
	},
	{
		event: 'roleDelete',
		async execute(ctx, role) {
			await sendLog(ctx, role.guild.id, roleChanged('delete', role, []));
		},
	},
	{
		event: 'roleUpdate',
		async execute(ctx, before, after) {
			const changes = diffRole(before, after);
			if (changes.length === 0) return;
			await sendLog(ctx, after.guild.id, roleChanged('update', after, changes));
		},
	},
	{
		event: 'channelCreate',
		async execute(ctx, channel) {
			await sendLog(
				ctx,
				channel.guild.id,
				channelChanged('create', channel, []),
			);
		},
	},
	{
		event: 'channelDelete',
		async execute(ctx, channel) {
			if (!isGuildChannel(channel)) return;
			await sendLog(
				ctx,
				channel.guild.id,
				channelChanged('delete', channel, []),
			);
		},
	},
	{
		event: 'channelUpdate',
		async execute(ctx, before, after) {
			if (!isGuildChannel(before) || !isGuildChannel(after)) return;
			const changes = diffChannel(before, after);
			if (changes.length === 0) return;
			await sendLog(
				ctx,
				after.guild.id,
				channelChanged('update', after, changes),
			);
		},
	},
	{
		event: 'guildMemberUpdate',
		async execute(ctx, before, after) {
			const guildId = after.guild.id;
			const user = { tag: memberTag(after), id: after.id };
			// Les rôles/pseudo d'un membre partiel (non en cache) sont inconnus :
			// on ne journalise que les comparaisons fiables.
			if (!before.partial) {
				const added = [...after.roles.cache.keys()].filter(
					(id) => !before.roles.cache.has(id),
				);
				const removed = [...before.roles.cache.keys()].filter(
					(id) => !after.roles.cache.has(id),
				);
				if (added.length > 0 || removed.length > 0) {
					await sendLog(
						ctx,
						guildId,
						memberRolesChanged(
							user,
							added.map((id) => `<@&${id}>`),
							removed.map((id) => `<@&${id}>`),
						),
					);
				}
				if (before.nickname !== after.nickname) {
					await sendLog(
						ctx,
						guildId,
						nicknameChanged(user, before.nickname, after.nickname),
					);
				}
			}
		},
	},
];

export const logsModule: Module = { name: 'logs', events };
