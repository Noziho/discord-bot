import { describe, expect, it } from 'vitest';
import { renderGreetingCard } from '../../../src/core/canvas/greeting-card.js';

const size = (png: Buffer) => ({
	w: png.readUInt32BE(16),
	h: png.readUInt32BE(20),
});

describe('renderGreetingCard', () => {
	it('renders a 1024x450 PNG without images', async () => {
		const png = await renderGreetingCard({
			title: 'Welcome alice',
			subtitle: 'Member #42',
			avatar: null,
			background: null,
		});
		expect(png.subarray(1, 4).toString()).toBe('PNG');
		expect(size(png)).toEqual({ w: 1024, h: 450 });
	});

	it('ignores unreadable images and very long names', async () => {
		const png = await renderGreetingCard({
			title: `Welcome ${'W'.repeat(200)}`,
			subtitle: 'Member #1',
			avatar: Buffer.from('nope'),
			background: Buffer.from('nope'),
		});
		expect(size(png)).toEqual({ w: 1024, h: 450 });
	});

	it('uses a real background image', async () => {
		const bg = await renderGreetingCard({
			title: 'a',
			subtitle: 'b',
			avatar: null,
			background: null,
		});
		const png = await renderGreetingCard({
			title: 'Welcome bob',
			subtitle: 'Member #2',
			avatar: bg,
			background: bg,
		});
		expect(size(png)).toEqual({ w: 1024, h: 450 });
	});
});
