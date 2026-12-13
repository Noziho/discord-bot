import { describe, expect, it } from 'vitest';
import {
	axisTicks,
	renderStatsChart,
} from '../../../src/core/canvas/stats-chart.js';

const size = (png: Buffer) => ({
	w: png.readUInt32BE(16),
	h: png.readUInt32BE(20),
});

function options(n: number, value: (i: number) => number, title = 'My server') {
	const days = Array.from(
		{ length: n },
		(_, i) => `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
	);
	const values = days.map((_, i) => value(i));
	return {
		title,
		days,
		series: [
			{ label: 'Joins', color: '#57F287', values },
			{ label: 'Leaves', color: '#ED4245', values },
			{ label: 'Messages', color: '#5865F2', values },
			{ label: 'Voice minutes', color: '#FEE75C', values },
		],
	};
}

describe('renderStatsChart', () => {
	it.each([7, 30, 90])('renders a 1000x700 PNG for %i days', async (n) => {
		const png = await renderStatsChart(options(n, (i) => i * 37));
		expect(png.subarray(1, 4).toString()).toBe('PNG');
		expect(size(png)).toEqual({ w: 1000, h: 700 });
	});

	it('renders a single day', async () => {
		const png = await renderStatsChart(options(1, () => 5));
		expect(size(png)).toEqual({ w: 1000, h: 700 });
	});

	it('renders all-zero data', async () => {
		const png = await renderStatsChart(options(7, () => 0));
		expect(size(png)).toEqual({ w: 1000, h: 700 });
	});

	it('renders a 200-character title', async () => {
		const png = await renderStatsChart(options(7, (i) => i, 'W'.repeat(200)));
		expect(size(png)).toEqual({ w: 1000, h: 700 });
	});
});

describe('axisTicks', () => {
	it.each([
		[1, [0, 1]],
		[5, [0, 1, 2, 3, 4, 5]],
		[20, [0, 5, 10, 15, 20]],
		[200, [0, 50, 100, 150, 200]],
		[1000, [0, 200, 400, 600, 800, 1000]],
	])('axisTicks(%i)', (top, expected) => {
		expect(axisTicks(top)).toEqual(expected);
	});
});
