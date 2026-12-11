import { describe, expect, it } from 'vitest';
import { renderRankCard } from '../../../src/core/canvas/rank-card.js';

const size = (png: Buffer) => ({
	w: png.readUInt32BE(16),
	h: png.readUInt32BE(20),
});

const base = {
	username: 'alice',
	avatar: null,
	level: 12,
	rank: 3,
	xpIntoLevel: 450,
	xpForNext: 1820,
};

describe('renderRankCard', () => {
	it('renders a 934x282 PNG without avatar', async () => {
		const png = await renderRankCard(base);
		expect(png.subarray(1, 4).toString()).toBe('PNG');
		expect(size(png)).toEqual({ w: 934, h: 282 });
	});

	it('renders unranked members', async () => {
		const png = await renderRankCard({ ...base, rank: null });
		expect(size(png)).toEqual({ w: 934, h: 282 });
	});

	it('ignores an unreadable avatar and a 200-character name', async () => {
		const png = await renderRankCard({
			...base,
			username: 'W'.repeat(200),
			avatar: Buffer.from('nope'),
		});
		expect(size(png)).toEqual({ w: 934, h: 282 });
	});

	it('does not crash on out-of-range progress', async () => {
		const over = await renderRankCard({ ...base, xpIntoLevel: 5000 });
		const zero = await renderRankCard({ ...base, xpForNext: 0 });
		expect(size(over)).toEqual({ w: 934, h: 282 });
		expect(size(zero)).toEqual({ w: 934, h: 282 });
	});
});
