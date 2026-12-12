import { describe, expect, it } from 'vitest';
import { UserError } from '../../../src/core/errors.js';
import { createDb } from '../../../src/db/index.js';
import {
	addAutoresponse,
	listAutoresponses,
	removeAutoresponse,
} from '../../../src/modules/autoresponder/store.js';

const input = (guildId: string) => ({
	guildId,
	trigger: 't',
	mode: 'contains' as const,
	response: 'r',
	reaction: null,
});

describe('autoresponse store', () => {
	it('caps per guild and ignores other guilds', () => {
		const db = createDb(':memory:');
		for (let i = 0; i < 50; i++) addAutoresponse(db, input('g1'));
		expect(() => addAutoresponse(db, input('g1'))).toThrow(UserError);
		expect(() => addAutoresponse(db, input('g2'))).not.toThrow();
		expect(listAutoresponses(db, 'g1')).toHaveLength(50);
	});
	it('lists by id and removes only in its guild', () => {
		const db = createDb(':memory:');
		const a = addAutoresponse(db, input('g1'));
		const b = addAutoresponse(db, input('g1'));
		expect(listAutoresponses(db, 'g1').map((r) => r.id)).toEqual([a, b]);
		expect(removeAutoresponse(db, 'g2', a)).toBe(false);
		expect(removeAutoresponse(db, 'g1', a)).toBe(true);
		expect(listAutoresponses(db, 'g1')).toHaveLength(1);
	});
});
