import { ChannelType } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { UserError } from '../../../src/core/errors.js';
import {
	type BackupChannel,
	type BackupData,
	type BackupRole,
	backupSummary,
	channelCreateOrder,
	loadReportText,
	mapOverwrites,
	parseBackupData,
	roleCreateOrder,
	unusedAssets,
} from '../../../src/modules/backups/rules.js';

const role = (
	id: string,
	position: number,
	extra: Partial<BackupRole> = {},
): BackupRole => ({
	id,
	name: id,
	color: 0,
	hoist: false,
	mentionable: false,
	permissions: '0',
	position,
	managed: false,
	everyone: false,
	...extra,
});
const channel = (
	id: string,
	type: number,
	position: number,
): BackupChannel => ({
	id,
	type,
	name: id,
	position,
	parentId: null,
	topic: null,
	nsfw: false,
	rateLimitPerUser: 0,
	bitrate: null,
	userLimit: null,
	overwrites: [],
});
const data = (
	iconFile: string | null,
	emojiFiles: (string | null)[] = [],
): BackupData => ({
	version: 1,
	guild: {
		name: 'g',
		iconFile,
		verificationLevel: 0,
		defaultMessageNotifications: 0,
		explicitContentFilter: 0,
		afkTimeout: 300,
		afkChannelId: null,
		systemChannelId: null,
	},
	roles: [],
	channels: [],
	emojis: emojiFiles.map((file, i) => ({ id: String(i), name: `e${i}`, file })),
	stickers: [],
});

describe('parseBackupData', () => {
	it('rejects broken JSON and unsupported versions', () => {
		expect(() => parseBackupData('{nope')).toThrow(UserError);
		expect(() => parseBackupData('{"version":2}')).toThrow(UserError);
		expect(() => parseBackupData('null')).toThrow(UserError);
	});
	it('round-trips', () => {
		const d = data('icon.png', ['a.png']);
		expect(parseBackupData(JSON.stringify(d))).toEqual(d);
	});
});

describe('roleCreateOrder', () => {
	it('sorts by descending position and drops everyone and managed roles', () => {
		const roles = [
			role('a', 1),
			role('b', 5),
			role('c', 3),
			role('e', 0, { everyone: true }),
			role('m', 9, { managed: true }),
		];
		expect(roleCreateOrder(roles).map((r) => r.id)).toEqual(['b', 'c', 'a']);
	});
});

describe('channelCreateOrder', () => {
	it('puts categories first, then others, each by position', () => {
		const channels = [
			channel('t2', ChannelType.GuildText, 2),
			channel('c2', ChannelType.GuildCategory, 4),
			channel('t1', ChannelType.GuildText, 1),
			channel('c1', ChannelType.GuildCategory, 3),
		];
		expect(channelCreateOrder(channels).map((c) => c.id)).toEqual([
			'c1',
			'c2',
			't1',
			't2',
		]);
	});
});

describe('mapOverwrites', () => {
	const o = (id: string, type: 'role' | 'member') => ({
		id,
		type,
		allow: '1',
		deny: '2',
	});
	it('remaps everyone and known roles, drops unknown roles, keeps members', () => {
		const result = mapOverwrites(
			[
				o('oldE', 'role'),
				o('r1', 'role'),
				o('gone', 'role'),
				o('u1', 'member'),
			],
			new Map([['r1', 'r1new']]),
			'oldE',
			'newE',
		);
		expect(result.map((x) => x.id)).toEqual(['newE', 'r1new', 'u1']);
	});
});

describe('unusedAssets', () => {
	it('returns only files no remaining backup uses', () => {
		const remaining = [data('icon.png', ['shared.png', null])];
		expect(unusedAssets(['shared.png', 'orphan.png'], remaining)).toEqual([
			'orphan.png',
		]);
	});
});

describe('backupSummary', () => {
	const row = {
		roleCount: 3,
		channelCount: 4,
		emojiCount: 5,
		stickerCount: 6,
		missingAssets: 0,
	};
	it('lists counts', () => {
		expect(backupSummary(row)).toBe(
			'3 roles, 4 channels, 5 emojis, 6 stickers',
		);
	});
	it('mentions missing images', () => {
		expect(backupSummary({ ...row, missingAssets: 2 })).toBe(
			'3 roles, 4 channels, 5 emojis, 6 stickers (2 images missing)',
		);
	});
});

describe('loadReportText', () => {
	const base = {
		rolesDeleted: 1,
		rolesCreated: 2,
		channelsDeleted: 3,
		channelsCreated: 4,
		emojisCreated: 5,
		stickersCreated: 6,
		failures: [] as string[],
	};
	it('reports without problems', () => {
		expect(loadReportText(7, 'Guild', base)).toBe(
			[
				'Backup #7 was loaded on Guild.',
				'Roles: 1 deleted, 2 created.',
				'Channels: 3 deleted, 4 created.',
				'Emojis: 5 created. Stickers: 6 created.',
			].join('\n'),
		);
	});
	it('caps problems at 10 lines', () => {
		const failures = Array.from({ length: 12 }, (_, i) => `f${i}`);
		const lines = loadReportText(7, 'Guild', { ...base, failures }).split('\n');
		expect(lines.filter((l) => l.startsWith('- '))).toHaveLength(10);
		expect(lines.at(-1)).toBe('…and 2 more.');
	});
	it('truncates to 2000 characters', () => {
		const failures = [
			'x'.repeat(500),
			'y'.repeat(500),
			'z'.repeat(500),
			'w'.repeat(500),
			'v'.repeat(500),
		];
		expect(loadReportText(7, 'Guild', { ...base, failures }).length).toBe(2000);
	});
});
