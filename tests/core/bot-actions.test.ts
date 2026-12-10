import { beforeEach, describe, expect, it } from 'vitest';
import {
	consumeBotAction,
	markBotAction,
	resetBotActions,
} from '../../src/core/bot-actions.js';

describe('bot actions', () => {
	beforeEach(() => resetBotActions());

	it('returns the case number once, then null', () => {
		markBotAction('g', 'u', 'ban', 7, 0);
		expect(consumeBotAction('g', 'u', 'ban', 1_000)).toBe(7);
		expect(consumeBotAction('g', 'u', 'ban', 1_000)).toBeNull();
	});
	it('expires after 30 seconds', () => {
		markBotAction('g', 'u', 'ban', 8, 0);
		expect(consumeBotAction('g', 'u', 'ban', 31_000)).toBeNull();
	});
	it('distinguishes type and guild', () => {
		markBotAction('g', 'u', 'ban', 1, 0);
		expect(consumeBotAction('g', 'u', 'kick', 0)).toBeNull();
		expect(consumeBotAction('g2', 'u', 'ban', 0)).toBeNull();
	});
});
