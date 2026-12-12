import { ChannelType } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { isExpired } from '../../../src/modules/backups/commands.js';
import { typeFields } from '../../../src/modules/backups/restore.js';
import type { BackupChannel } from '../../../src/modules/backups/rules.js';

const base: BackupChannel = {
	id: '1',
	type: 0,
	name: 'c',
	position: 0,
	parentId: null,
	topic: 'hi',
	nsfw: true,
	rateLimitPerUser: 5,
	bitrate: 64000,
	userLimit: 10,
	overwrites: [],
};

describe('typeFields', () => {
	it('gives text channels topic, nsfw and slow mode only', () => {
		expect(typeFields(base, ChannelType.GuildText)).toEqual({
			topic: 'hi',
			nsfw: true,
			rateLimitPerUser: 5,
		});
	});
	it('leaves slow mode out of announcement channels', () => {
		expect(typeFields(base, ChannelType.GuildAnnouncement)).toEqual({
			topic: 'hi',
			nsfw: true,
		});
	});
	it('gives voice channels bitrate and user limit, not a topic', () => {
		expect(typeFields(base, ChannelType.GuildVoice)).toEqual({
			nsfw: true,
			rateLimitPerUser: 5,
			bitrate: 64000,
			userLimit: 10,
		});
	});
	it('clamps the bitrate to the server maximum', () => {
		expect(typeFields(base, ChannelType.GuildVoice, 32000).bitrate).toBe(32000);
	});
	it('gives categories nothing', () => {
		expect(typeFields(base, ChannelType.GuildCategory)).toEqual({});
	});
});

describe('isExpired', () => {
	it('expires after 60 seconds', () => {
		expect(isExpired(0, 60_000)).toBe(false);
		expect(isExpired(0, 60_001)).toBe(true);
	});
});
