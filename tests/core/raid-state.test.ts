import { beforeEach, describe, expect, it } from 'vitest';
import {
	isRaidActive,
	markRaid,
	resetRaidState,
} from '../../src/core/raid-state.js';

describe('raid state', () => {
	beforeEach(resetRaidState);

	it('is active until the deadline, per guild', () => {
		markRaid('g', 1_000);
		expect(isRaidActive('g', 999)).toBe(true);
		expect(isRaidActive('other', 999)).toBe(false);
		expect(isRaidActive('g', 1_000)).toBe(false);
		expect(isRaidActive('g', 1)).toBe(false);
	});
});
