import { beforeEach, describe, expect, it } from 'vitest';
import {
	addAutorole,
	getGreetingConfig,
	removeAutorole,
	updateGreetingConfig,
} from '../../src/db/greeting-config.js';
import { createDb, type Db } from '../../src/db/index.js';

let db: Db;

beforeEach(() => {
	db = createDb(':memory:');
});

describe('greeting-config', () => {
	it('returns defaults for an unknown server', () => {
		const c = getGreetingConfig(db, 'g');
		expect(c.welcomeChannelId).toBeNull();
		expect(c.welcomeMessage).toBe('Welcome {user} to **{server}**!');
		expect(c.goodbyeMessage).toBe('**{username}** has left {server}.');
		expect(c.boostMessage).toBe('Thank you {user} for boosting **{server}**!');
		expect(c.welcomeImage).toBe(true);
		expect(c.goodbyeImage).toBe(true);
		expect(c.autoroleIds).toEqual([]);
	});

	it('updates fields and resets a message to default with null', () => {
		updateGreetingConfig(db, 'g', {
			welcomeChannelId: 'c1',
			welcomeMessage: 'Hi {user}',
		});
		expect(getGreetingConfig(db, 'g').welcomeMessage).toBe('Hi {user}');
		updateGreetingConfig(db, 'g', { welcomeMessage: null });
		expect(getGreetingConfig(db, 'g').welcomeMessage).toBe(
			'Welcome {user} to **{server}**!',
		);
		expect(getGreetingConfig(db, 'g').welcomeChannelId).toBe('c1');
	});

	it('leaves a field unchanged when it is undefined', () => {
		updateGreetingConfig(db, 'g', { boostChannelId: 'c2' });
		updateGreetingConfig(db, 'g', { boostChannelId: undefined });
		expect(getGreetingConfig(db, 'g').boostChannelId).toBe('c2');
	});

	it('manages auto roles without duplicates and caps them at 10', () => {
		addAutorole(db, 'g', 'r1');
		addAutorole(db, 'g', 'r1');
		expect(getGreetingConfig(db, 'g').autoroleIds).toEqual(['r1']);
		for (let i = 2; i <= 10; i++) addAutorole(db, 'g', `r${i}`);
		expect(() => addAutorole(db, 'g', 'r11')).toThrow(
			'You can have at most 10 auto roles.',
		);
		expect(removeAutorole(db, 'g', 'r1')).toBe(true);
		expect(removeAutorole(db, 'g', 'r1')).toBe(false);
	});

	it('isolates servers', () => {
		updateGreetingConfig(db, 'a', {
			welcomeChannelId: 'c1',
			welcomeMessage: 'Custom',
			welcomeImage: false,
		});
		addAutorole(db, 'a', 'r1');
		const b = getGreetingConfig(db, 'b');
		expect(b.welcomeChannelId).toBeNull();
		expect(b.welcomeMessage).toBe('Welcome {user} to **{server}**!');
		expect(b.welcomeImage).toBe(true);
		expect(b.autoroleIds).toEqual([]);
	});
});
