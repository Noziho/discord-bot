import type { EmbedBuilder } from 'discord.js';
import { formatDuration } from '../../core/duration.js';
import { COLORS, infoEmbed } from '../../core/embeds.js';
import { truncate } from '../../core/text.js';

const DESC_MAX = 4096;
const FIELD_MAX = 1024;

type UserRef = { tag: string; id: string };

const who = (tag: string | null, id: string | null) =>
	tag === null && id === null
		? 'unknown'
		: `${tag ?? 'unknown'} (${id ?? 'unknown'})`;

const base = (
	title: string,
	description: string,
	color: number = COLORS.info,
) =>
	infoEmbed(truncate(description, DESC_MAX))
		.setTitle(truncate(title, 256))
		.setColor(color)
		.setTimestamp(new Date());

const list = (items: string[], empty = 'none') =>
	truncate(items.length > 0 ? items.join('\n') : empty, FIELD_MAX);

export function messageDeleted(m: {
	authorTag: string | null;
	authorId: string | null;
	channelId: string;
	content: string | null;
	attachmentCount: number;
}): EmbedBuilder {
	const lines = [
		`**Author:** ${who(m.authorTag, m.authorId)}`,
		`**Channel:** <#${m.channelId}>`,
	];
	if (m.attachmentCount > 0)
		lines.push(`**Attachments:** ${m.attachmentCount}`);
	const content =
		m.content === null ? 'unknown content' : m.content || '(empty)';
	lines.push(`**Content:** ${truncate(content, FIELD_MAX)}`);
	return base('Message deleted', lines.join('\n'), COLORS.error);
}

export function messageEdited(m: {
	authorTag: string | null;
	authorId: string | null;
	channelId: string;
	url: string;
	before: string | null;
	after: string;
}): EmbedBuilder {
	return base(
		'Message edited',
		[
			`**Author:** ${who(m.authorTag, m.authorId)}`,
			`**Channel:** <#${m.channelId}> — [jump to message](${m.url})`,
		].join('\n'),
		COLORS.warning,
	).addFields(
		{
			name: 'Before',
			value: truncate(
				m.before === null ? 'unknown content' : m.before || '(empty)',
				FIELD_MAX,
			),
		},
		{ name: 'After', value: truncate(m.after || '(empty)', FIELD_MAX) },
	);
}

export function memberJoined(
	u: UserRef & { createdAt: Date },
	now: Date,
): EmbedBuilder {
	const seconds = Math.max(0, (now.getTime() - u.createdAt.getTime()) / 1000);
	const age = formatDuration(seconds).split(' ')[0] as string;
	return base(
		'Member joined',
		`**User:** ${u.tag} (${u.id}) <@${u.id}>\n**Account:** created ${age} ago`,
		COLORS.success,
	);
}

export function memberLeft(u: UserRef & { roleIds: string[] }): EmbedBuilder {
	return base(
		'Member left',
		`**User:** ${u.tag} (${u.id})`,
		COLORS.error,
	).addFields({
		name: 'Roles',
		value: list(u.roleIds.map((r) => `<@&${r}>`)),
	});
}

export function banChanged(
	kind: 'ban' | 'unban',
	u: UserRef,
	viaBotCase: number | null,
): EmbedBuilder {
	const title = kind === 'ban' ? 'Member banned' : 'Member unbanned';
	const color = kind === 'ban' ? COLORS.error : COLORS.success;
	const head = `**User:** ${u.tag} (${u.id})`;
	if (viaBotCase !== null) {
		return base(title, `${head}\nvia the bot, case #${viaBotCase}`, color);
	}
	return base(
		title,
		`${head}\nDone outside the bot (Discord client or another tool); no moderation case was recorded.`,
		color,
	);
}

const kindLabel = { create: 'created', delete: 'deleted', update: 'updated' };

function changeEmbed(
	noun: string,
	kind: 'create' | 'delete' | 'update',
	target: { name: string; id: string },
	changes: string[],
): EmbedBuilder {
	const e = base(
		`${noun} ${kindLabel[kind]}`,
		`**${noun}:** ${target.name} (${target.id})`,
	);
	if (changes.length > 0) {
		e.addFields({ name: 'Changes', value: list(changes) });
	}
	return e;
}

export const roleChanged = (
	kind: 'create' | 'delete' | 'update',
	r: { name: string; id: string },
	changes: string[],
) => changeEmbed('Role', kind, r, changes);

export const channelChanged = (
	kind: 'create' | 'delete' | 'update',
	c: { name: string; id: string },
	changes: string[],
) => changeEmbed('Channel', kind, c, changes);

export function memberRolesChanged(
	u: UserRef,
	added: string[],
	removed: string[],
): EmbedBuilder {
	const e = base('Member roles updated', `**User:** ${u.tag} (${u.id})`);
	if (added.length > 0) e.addFields({ name: 'Added', value: list(added) });
	if (removed.length > 0)
		e.addFields({ name: 'Removed', value: list(removed) });
	return e;
}

export function nicknameChanged(
	u: UserRef,
	before: string | null,
	after: string | null,
): EmbedBuilder {
	return base('Nickname changed', `**User:** ${u.tag} (${u.id})`).addFields(
		{ name: 'Before', value: truncate(before ?? 'none', FIELD_MAX) },
		{ name: 'After', value: truncate(after ?? 'none', FIELD_MAX) },
	);
}
