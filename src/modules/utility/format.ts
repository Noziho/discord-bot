import { EmbedBuilder } from 'discord.js';
import { formatDuration } from '../../core/duration.js';
import { COLORS } from '../../core/embeds.js';
import { truncate } from '../../core/text.js';

function unix(date: Date): number {
	return Math.floor(date.getTime() / 1000);
}

function dateTag(date: Date): string {
	return `<t:${unix(date)}:D>`;
}

// Age rounded down to its largest unit, e.g. "3d".
function roughAge(from: Date, now: Date): string {
	const seconds = Math.max(0, (now.getTime() - from.getTime()) / 1000);
	return formatDuration(seconds).split(' ')[0] as string;
}

export type UserInfo = {
	id: string;
	tag: string;
	avatarUrl: string;
	createdAt: Date;
	bot: boolean;
};

export type MemberInfo = {
	joinedAt: Date | null;
	nickname: string | null;
	roleIds: string[];
};

export function userInfoEmbed(
	u: UserInfo,
	m: MemberInfo | null,
	now: Date,
): EmbedBuilder {
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(u.tag)
		.setThumbnail(u.avatarUrl)
		.addFields(
			{ name: 'ID', value: u.id, inline: true },
			{
				name: 'Account created',
				value: `${dateTag(u.createdAt)} (${roughAge(u.createdAt, now)} ago)`,
				inline: true,
			},
			{ name: 'Bot', value: u.bot ? 'Yes' : 'No', inline: true },
		);
	if (!m) {
		return embed.addFields({ name: 'Member', value: 'Not in this server' });
	}
	const roles = m.roleIds.map((id) => `<@&${id}>`).join(' ');
	return embed.addFields(
		{
			name: 'Joined server',
			value: m.joinedAt ? dateTag(m.joinedAt) : 'Unknown',
			inline: true,
		},
		{ name: 'Nickname', value: m.nickname ?? 'None', inline: true },
		{
			name: `Roles (${m.roleIds.length})`,
			value: roles ? truncate(roles, 1024) : 'None',
		},
	);
}

export type ServerInfo = {
	name: string;
	id: string;
	iconUrl: string | null;
	ownerId: string;
	createdAt: Date;
	memberCount: number;
	channelCount: number;
	roleCount: number;
	boostCount: number;
	boostTier: number;
};

export function serverInfoEmbed(g: ServerInfo): EmbedBuilder {
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(g.name)
		.addFields(
			{ name: 'Owner', value: `<@${g.ownerId}>`, inline: true },
			{ name: 'Created', value: dateTag(g.createdAt), inline: true },
			{ name: 'Members', value: String(g.memberCount), inline: true },
			{ name: 'Channels', value: String(g.channelCount), inline: true },
			{ name: 'Roles', value: String(g.roleCount), inline: true },
			{
				name: 'Boosts',
				value: `${g.boostCount} (level ${g.boostTier})`,
				inline: true,
			},
			{ name: 'ID', value: g.id, inline: true },
		);
	if (g.iconUrl) embed.setThumbnail(g.iconUrl);
	return embed;
}

export type BotInfo = {
	tag: string;
	guildCount: number;
	uptimeMs: number;
	memoryMb: number;
	nodeVersion: string;
	discordJsVersion: string;
};

export function botInfoEmbed(b: BotInfo): EmbedBuilder {
	return new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(b.tag)
		.addFields(
			{ name: 'Servers', value: String(b.guildCount), inline: true },
			{
				name: 'Uptime',
				value: formatDuration(Math.floor(b.uptimeMs / 1000)),
				inline: true,
			},
			{
				name: 'Memory',
				value: `${Math.floor(b.memoryMb)} MB`,
				inline: true,
			},
			{ name: 'Node.js', value: b.nodeVersion, inline: true },
			{ name: 'discord.js', value: b.discordJsVersion, inline: true },
		);
}
