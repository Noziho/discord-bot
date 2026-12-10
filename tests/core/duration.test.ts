import { describe, expect, it } from 'vitest';
import {
	formatDuration,
	MAX_TIMEOUT_SECONDS,
	parseDuration,
} from '../../src/core/duration.js';

describe('parseDuration', () => {
	it('parses single units', () => {
		expect(parseDuration('10m')).toBe(600);
		expect(parseDuration('2h')).toBe(7200);
		expect(parseDuration('1j')).toBe(86400);
		expect(parseDuration('1d')).toBe(86400);
		expect(parseDuration('2w')).toBe(1_209_600);
	});
	it('parses combined units, ignoring spaces and case', () => {
		expect(parseDuration('1h30m')).toBe(5400);
		expect(parseDuration(' 1H 30M ')).toBe(5400);
	});
	it('returns null when invalid or zero', () => {
		for (const bad of ['', 'abc', '10', '0m', '-5m', '5x'])
			expect(parseDuration(bad)).toBeNull();
	});
});

describe('formatDuration', () => {
	it('formats durations', () => {
		expect(formatDuration(600)).toBe('10m');
		expect(formatDuration(90061)).toBe('1d 1h 1m 1s');
	});
});

describe('MAX_TIMEOUT_SECONDS', () => {
	it('is 28 days', () => {
		expect(MAX_TIMEOUT_SECONDS).toBe(2_419_200);
	});
});
