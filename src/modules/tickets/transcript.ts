import type { GuildTextBasedChannel, Message } from 'discord.js';
import { padTicketNumber } from './rules.js';

export type TranscriptMessage = {
	authorId: string;
	authorName: string;
	bot: boolean;
	createdAt: Date;
	content: string;
	attachments: { name: string; url: string }[];
	embeds: { title: string | null; description: string | null }[];
};

export type TranscriptMeta = {
	guildName: string;
	channelName: string;
	number: number;
	categoryName: string;
	ownerTag: string;
	reason?: string | null;
	openedAt: Date;
	closedAt: Date;
	closedByTag: string;
	claimedByTag: string | null;
	truncated: boolean;
};

const MAX_MESSAGES = 2000;

export function escapeHtml(s: string): string {
	return s
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

function formatDate(d: Date): string {
	const p = (n: number) => String(n).padStart(2, '0');
	return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

function multiline(s: string): string {
	return escapeHtml(s).replace(/\r?\n/g, '<br>');
}

function isSafeUrl(url: string): boolean {
	return /^https?:\/\//i.test(url);
}

function renderMessage(m: TranscriptMessage): string {
	const parts: string[] = [];
	parts.push(
		`<div class="msg"><div class="head"><span class="author">${escapeHtml(m.authorName)}</span>${m.bot ? ' <span class="bot">BOT</span>' : ''} <span class="time">${formatDate(m.createdAt)}</span></div>`,
	);
	if (m.content)
		parts.push(`<div class="content">${multiline(m.content)}</div>`);
	for (const e of m.embeds) {
		if (!e.title && !e.description) continue;
		parts.push(
			`<div class="embed">${e.title ? `<strong>${multiline(e.title)}</strong>` : ''}${e.title && e.description ? '<br>' : ''}${e.description ? multiline(e.description) : ''}</div>`,
		);
	}
	for (const a of m.attachments) {
		const name = escapeHtml(a.name);
		parts.push(
			isSafeUrl(a.url)
				? `<div class="att">Attachment: <a href="${escapeHtml(a.url)}" rel="noopener noreferrer">${name}</a></div>`
				: `<div class="att">Attachment: ${name}</div>`,
		);
	}
	parts.push('</div>');
	return parts.join('');
}

const CSS =
	'body{background:#1e1f22;color:#dbdee1;font-family:sans-serif;margin:0;padding:24px}' +
	'h1{margin:0 0 12px;font-size:22px}.meta{background:#2b2d31;padding:12px 16px;border-radius:6px;margin-bottom:16px;line-height:1.6}' +
	'.warn{color:#f0b232;margin-bottom:16px}.msg{padding:8px 0;border-bottom:1px solid #2b2d31}' +
	'.author{font-weight:600;color:#fff}.time{color:#949ba4;font-size:12px}' +
	'.bot{background:#5865f2;color:#fff;font-size:10px;padding:1px 4px;border-radius:3px}' +
	'.content{margin-top:4px;word-wrap:break-word}.embed{margin-top:4px;padding:6px 10px;border-left:4px solid #4e5058;background:#2b2d31}' +
	'.att{margin-top:4px}a{color:#00a8fc}';

export function renderTranscript(
	meta: TranscriptMeta,
	messages: TranscriptMessage[],
): string {
	const e = escapeHtml;
	const title = `Ticket #${padTicketNumber(meta.number)}`;
	const body =
		messages.length === 0
			? '<p>No messages.</p>'
			: messages.map(renderMessage).join('\n');
	return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${e(title)} - ${e(meta.guildName)}</title><style>${CSS}</style></head><body>
<h1>${e(title)}</h1>
<div class="meta">
Server: ${e(meta.guildName)}<br>
Category: ${e(meta.categoryName)}<br>
Opened by: ${e(meta.ownerTag)}<br>
${meta.reason ? `Reason: ${e(meta.reason)}<br>\n` : ''}Claimed by: ${meta.claimedByTag ? e(meta.claimedByTag) : 'Unclaimed'}<br>
Opened: ${formatDate(meta.openedAt)}<br>
Closed: ${formatDate(meta.closedAt)} by ${e(meta.closedByTag)}<br>
Messages: ${messages.length}
</div>
${meta.truncated ? `<div class="warn">Only the last ${MAX_MESSAGES} messages are included.</div>\n` : ''}${body}
</body></html>
`;
}

function toTranscriptMessage(m: Message): TranscriptMessage {
	return {
		authorId: m.author.id,
		authorName: m.member?.displayName ?? m.author.username,
		bot: m.author.bot,
		createdAt: m.createdAt,
		content: m.content,
		attachments: [...m.attachments.values()].map((a) => ({
			name: a.name,
			url: a.url,
		})),
		embeds: m.embeds.map((e) => ({
			title: e.title,
			description: e.description,
		})),
	};
}

export async function collectMessages(
	channel: GuildTextBasedChannel,
	limit = MAX_MESSAGES,
): Promise<{ messages: TranscriptMessage[]; truncated: boolean }> {
	const out: TranscriptMessage[] = [];
	let before: string | undefined;
	let truncated = false;
	while (true) {
		const page = await channel.messages.fetch({ limit: 100, before });
		if (page.size === 0) break;
		for (const m of page.values()) {
			if (out.length >= limit) {
				truncated = true;
				break;
			}
			out.push(toTranscriptMessage(m));
		}
		if (truncated || page.size < 100) break;
		before = page.last()?.id;
	}
	return { messages: out.reverse(), truncated };
}
