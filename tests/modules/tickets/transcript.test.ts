import { describe, expect, it } from 'vitest';
import {
	escapeHtml,
	renderTranscript,
	type TranscriptMessage,
	type TranscriptMeta,
} from '../../../src/modules/tickets/transcript.js';

const meta: TranscriptMeta = {
	guildName: 'My Guild',
	channelName: 'ticket-0042',
	number: 42,
	categoryName: 'Support',
	ownerTag: 'owner#0001',
	openedAt: new Date('2026-01-02T03:04:05Z'),
	closedAt: new Date('2026-01-02T05:06:07Z'),
	closedByTag: 'staff#0002',
	claimedByTag: 'staff#0002',
	truncated: false,
};

function msg(over: Partial<TranscriptMessage> = {}): TranscriptMessage {
	return {
		authorId: '1',
		authorName: 'Alice',
		bot: false,
		createdAt: new Date('2026-01-02T03:05:00Z'),
		content: 'hello',
		attachments: [],
		embeds: [],
		...over,
	};
}

describe('escapeHtml', () => {
	it('escapes & < > " and apostrophe', () => {
		expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
	});
});

describe('renderTranscript', () => {
	it('shows the escaped reason only when there is one', () => {
		expect(renderTranscript({ ...meta, reason: '<b>help</b>' }, [])).toContain(
			'Reason: &lt;b&gt;help&lt;/b&gt;<br>',
		);
		expect(renderTranscript(meta, [])).not.toContain('Reason:');
	});

	it('escapes script content and emits no script tag', () => {
		const html = renderTranscript(meta, [
			msg({ content: '<script>alert(1)</script>' }),
		]);
		expect(html).toContain('&lt;script&gt;');
		expect(html).not.toContain('<script');
	});

	it('escapes hostile author names', () => {
		const html = renderTranscript(meta, [
			msg({ authorName: '"><img src=x onerror=alert(1)>' }),
		]);
		expect(html).not.toContain('<img');
		expect(html).toContain('&quot;&gt;&lt;img');
	});

	it('escapes embeds and attachment names', () => {
		const html = renderTranscript(meta, [
			msg({
				embeds: [{ title: '<b>t</b>', description: '<i>d</i>' }],
				attachments: [{ name: '<u>n</u>', url: 'https://x.test/a' }],
			}),
		]);
		expect(html).not.toContain('<b>');
		expect(html).not.toContain('<i>');
		expect(html).not.toContain('<u>');
		expect(html).toContain('&lt;b&gt;t&lt;/b&gt;');
	});

	it('drops javascript: links and keeps https links', () => {
		const html = renderTranscript(meta, [
			msg({
				attachments: [
					{ name: 'bad', url: 'javascript:alert(1)' },
					{ name: 'good', url: 'https://cdn.discordapp.com/a.png' },
				],
			}),
		]);
		expect(html).not.toContain('javascript:');
		expect(html).toContain('href="https://cdn.discordapp.com/a.png"');
	});

	it('escapes quotes inside attachment urls', () => {
		const html = renderTranscript(meta, [
			msg({
				attachments: [{ name: 'x', url: 'https://a.test/"onmouseover="x' }],
			}),
		]);
		expect(html).not.toContain('"onmouseover');
	});

	it('keeps message order and shows the BOT badge', () => {
		const html = renderTranscript(meta, [
			msg({ content: 'first-msg' }),
			msg({ content: 'second-msg', bot: true, authorName: 'Robo' }),
		]);
		expect(html.indexOf('first-msg')).toBeLessThan(html.indexOf('second-msg'));
		expect(html).toContain('BOT');
	});

	it('converts newlines to <br>', () => {
		expect(renderTranscript(meta, [msg({ content: 'a\nb' })])).toContain(
			'a<br>b',
		);
	});

	it('handles empty, truncated, unclaimed and number', () => {
		const html = renderTranscript(
			{ ...meta, truncated: true, claimedByTag: null },
			[],
		);
		expect(html).toContain('No messages.');
		expect(html).toContain('Only the last 2000 messages are included.');
		expect(html).toContain('Unclaimed');
		expect(html).toContain('Ticket #0042');
		expect(html).toContain('2026-01-02 03:04 UTC');
		expect(html).toContain('<!DOCTYPE html>');
	});
});
