import { describe, expect, it } from 'vitest';
import {
	buildReportEmbed,
	reportCooldown,
} from '../../../src/modules/report/index.js';

const fields = (e: ReturnType<typeof buildReportEmbed>) =>
	e.toJSON().fields ?? [];

describe('buildReportEmbed', () => {
	it('includes reason, reporter and target', () => {
		const e = buildReportEmbed({
			reporterId: '1',
			targetId: '2',
			reason: 'spam spam',
		});
		const json = JSON.stringify(e.toJSON());
		expect(json).toContain('spam spam');
		expect(json).toContain('<@1>');
		expect(json).toContain('<@2>');
	});

	it('includes the message link when provided', () => {
		const url = 'https://discord.com/channels/1/2/3';
		const e = buildReportEmbed({
			reporterId: '1',
			targetId: '2',
			reason: 'r',
			messageUrl: url,
			messageContent: 'hello',
		});
		expect(JSON.stringify(e.toJSON())).toContain(url);
	});

	it('truncates message content to 1024', () => {
		const e = buildReportEmbed({
			reporterId: '1',
			targetId: '2',
			reason: 'r',
			messageUrl: 'https://x',
			messageContent: 'a'.repeat(3000),
		});
		for (const f of fields(e)) expect(f.value.length).toBeLessThanOrEqual(1024);
		expect(fields(e).some((f) => f.value.includes('aaa'))).toBe(true);
	});
});

describe('reportCooldown', () => {
	it('refuses a second report within a minute, other guild allowed', () => {
		expect(reportCooldown.tryConsume('g1:u1', 1000).ok).toBe(true);
		expect(reportCooldown.tryConsume('g1:u1', 2000).ok).toBe(false);
		expect(reportCooldown.tryConsume('g2:u1', 2000).ok).toBe(true);
	});
});
