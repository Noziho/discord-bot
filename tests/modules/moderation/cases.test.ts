import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../../src/db/index.js';
import {
	createCase,
	deactivateWarning,
	listActiveWarnings,
} from '../../../src/modules/moderation/cases.js';

let db: Db;

beforeEach(() => {
	db = createDb(':memory:');
});

describe('cases', () => {
	it('numérote par serveur', () => {
		expect(
			createCase(db, {
				guildId: 'g1',
				type: 'warn',
				targetId: 'u',
				moderatorId: 'm',
			}).caseNumber,
		).toBe(1);
		expect(
			createCase(db, {
				guildId: 'g1',
				type: 'ban',
				targetId: 'u',
				moderatorId: 'm',
			}).caseNumber,
		).toBe(2);
		expect(
			createCase(db, {
				guildId: 'g2',
				type: 'warn',
				targetId: 'u',
				moderatorId: 'm',
			}).caseNumber,
		).toBe(1);
	});

	it('renvoie les champs du cas', () => {
		const c = createCase(db, {
			guildId: 'g1',
			type: 'timeout',
			targetId: 'u',
			moderatorId: 'm',
			reason: 'spam',
			durationSeconds: 60,
		});
		expect(c).toMatchObject({
			guildId: 'g1',
			type: 'timeout',
			targetId: 'u',
			moderatorId: 'm',
			reason: 'spam',
			durationSeconds: 60,
			active: true,
		});
		expect(c.createdAt).toBeInstanceOf(Date);
		const d = createCase(db, {
			guildId: 'g1',
			type: 'clear',
			targetId: null,
			moderatorId: 'm',
		});
		expect(d.reason).toBeNull();
		expect(d.durationSeconds).toBeNull();
		expect(d.targetId).toBeNull();
	});

	it('liste et désactive les avertissements', () => {
		createCase(db, {
			guildId: 'g1',
			type: 'warn',
			targetId: 'u',
			moderatorId: 'm',
		});
		createCase(db, {
			guildId: 'g1',
			type: 'ban',
			targetId: 'u',
			moderatorId: 'm',
		});
		expect(listActiveWarnings(db, 'g1', 'u').map((c) => c.caseNumber)).toEqual([
			1,
		]);
		expect(deactivateWarning(db, 'g1', 1)?.active).toBe(false);
		expect(deactivateWarning(db, 'g1', 1)).toBeNull();
		expect(deactivateWarning(db, 'g1', 2)).toBeNull();
		expect(deactivateWarning(db, 'g1', 99)).toBeNull();
		expect(listActiveWarnings(db, 'g1', 'u')).toEqual([]);
	});

	it('trie du plus récent au plus ancien', () => {
		for (let i = 0; i < 3; i++) {
			createCase(db, {
				guildId: 'g1',
				type: 'warn',
				targetId: 'u',
				moderatorId: 'm',
			});
		}
		createCase(db, {
			guildId: 'g1',
			type: 'warn',
			targetId: 'other',
			moderatorId: 'm',
		});
		expect(listActiveWarnings(db, 'g1', 'u').map((c) => c.caseNumber)).toEqual([
			3, 2, 1,
		]);
	});
});
