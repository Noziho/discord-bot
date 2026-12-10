import type { APIEmbed } from 'discord.js';
import { describe, expect, it } from 'vitest';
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
} from '../../../src/modules/logs/format.js';

const fieldsOk = (e: { toJSON(): APIEmbed }) => {
	const j = e.toJSON();
	expect((j.description ?? '').length).toBeLessThanOrEqual(4096);
	expect((j.title ?? '').length).toBeLessThanOrEqual(256);
	for (const f of j.fields ?? []) {
		expect(f.value.length).toBeLessThanOrEqual(1024);
		expect(f.name.length).toBeLessThanOrEqual(256);
	}
};

describe('logs format', () => {
	it('messageDeleted handles unknown content and author', () => {
		const e = messageDeleted({
			authorTag: null,
			authorId: null,
			channelId: 'c',
			content: null,
			attachmentCount: 0,
		});
		expect(e.toJSON().description).toContain('unknown content');
		expect(e.toJSON().description).toContain('unknown');
	});

	it('messageDeleted respects limits', () => {
		const e = messageDeleted({
			authorTag: 'a',
			authorId: '1',
			channelId: 'c',
			content: 'x'.repeat(4000),
			attachmentCount: 2,
		});
		expect(JSON.stringify(e.toJSON()).length).toBeLessThan(6000);
		fieldsOk(e);
	});

	it('messageEdited respects limits', () => {
		const e = messageEdited({
			authorTag: 'a',
			authorId: '1',
			channelId: 'c',
			url: 'https://x',
			before: null,
			after: 'y'.repeat(4000),
		});
		fieldsOk(e);
		expect(JSON.stringify(e.toJSON())).toContain('unknown content');
	});

	it('banChanged short vs full', () => {
		expect(
			banChanged('ban', { tag: 'a', id: '1' }, 12).toJSON().description,
		).toContain('case #12');
		const full = banChanged('unban', { tag: 'a', id: '1' }, null).toJSON();
		expect(full.description).not.toContain('case #');
	});

	it('memberJoined shows account age', () => {
		const e = memberJoined(
			{ tag: 'a', id: '1', createdAt: new Date('2026-12-07') },
			new Date('2026-12-10'),
		);
		expect(e.toJSON().description).toContain('3d');
	});

	it('memberJoined rounds down to largest unit', () => {
		const e = memberJoined(
			{ tag: 'a', id: '1', createdAt: new Date('2026-12-07T00:00:00Z') },
			new Date('2026-12-10T05:30:00Z'),
		);
		expect(e.toJSON().description).toContain('3d ago');
		expect(e.toJSON().description).not.toContain('5h');
	});

	it('other formatters stay within limits', () => {
		const many = Array.from({ length: 200 }, (_, i) => `change ${i}`);
		fieldsOk(roleChanged('update', { name: 'r', id: '1' }, many));
		fieldsOk(channelChanged('update', { name: 'c', id: '1' }, many));
		fieldsOk(memberRolesChanged({ tag: 'a', id: '1' }, many, many));
		fieldsOk(memberLeft({ tag: 'a', id: '1', roleIds: many }));
		fieldsOk(nicknameChanged({ tag: 'a', id: '1' }, null, 'z'.repeat(2000)));
		expect(
			JSON.stringify(
				nicknameChanged({ tag: 'a', id: '1' }, null, null).toJSON(),
			),
		).toContain('none');
	});
});
