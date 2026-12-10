import { describe, expect, it } from 'vitest';
import type { GuildConfig } from '../../../src/db/guild-config.js';
import { formatConfig } from '../../../src/modules/config/format.js';

const base: GuildConfig = {
	guildId: 'g1',
	logChannelId: null,
	modLogChannelId: null,
	reportChannelId: null,
	modRoleIds: [],
	adminRoleIds: [],
	dmOnSanction: true,
};

const count = (s: string, sub: string) => s.split(sub).length - 1;

describe('formatConfig', () => {
	it('shows defaults', () => {
		const out = formatConfig(base);
		expect(count(out, 'not set')).toBe(3);
		expect(count(out, 'none')).toBe(2);
		expect(out).toContain('enabled');
	});

	it('shows filled values', () => {
		const out = formatConfig({
			...base,
			logChannelId: 'c1',
			modLogChannelId: 'c2',
			reportChannelId: 'c3',
			modRoleIds: ['r1'],
			adminRoleIds: ['r2', 'r3'],
			dmOnSanction: false,
		});
		expect(out).toContain('<#c1>');
		expect(out).toContain('<@&r1>');
		expect(out).toContain('<@&r2>, <@&r3>');
		expect(out).toContain('disabled');
		expect(out).not.toContain('not set');
	});
});
