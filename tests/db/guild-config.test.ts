import { beforeEach, describe, expect, it } from 'vitest';
import {
	addRole,
	getGuildConfig,
	removeRole,
	updateGuildConfig,
} from '../../src/db/guild-config.js';
import { createDb, type Db } from '../../src/db/index.js';

let db: Db;

beforeEach(() => {
	db = createDb(':memory:');
});

describe('guild-config', () => {
	it('renvoie les valeurs par défaut pour un serveur inconnu', () => {
		expect(getGuildConfig(db, 'g1')).toEqual({
			guildId: 'g1',
			logChannelId: null,
			modLogChannelId: null,
			reportChannelId: null,
			modRoleIds: [],
			adminRoleIds: [],
			dmOnSanction: true,
		});
	});

	it('update crée puis modifie la ligne', () => {
		updateGuildConfig(db, 'g1', { logChannelId: 'c1' });
		expect(updateGuildConfig(db, 'g1', { dmOnSanction: false })).toMatchObject({
			logChannelId: 'c1',
			dmOnSanction: false,
		});
	});

	it('addRole ne duplique pas et removeRole retire', () => {
		addRole(db, 'g1', 'mod', 'r1');
		addRole(db, 'g1', 'mod', 'r1');
		expect(getGuildConfig(db, 'g1').modRoleIds).toEqual(['r1']);
		expect(removeRole(db, 'g1', 'mod', 'r1').modRoleIds).toEqual([]);
	});

	it('isole les serveurs', () => {
		addRole(db, 'g1', 'admin', 'r1');
		expect(getGuildConfig(db, 'g2').adminRoleIds).toEqual([]);
	});
});
