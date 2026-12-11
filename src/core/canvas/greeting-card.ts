import { createCanvas, type Image } from '@napi-rs/canvas';
import { drawRoundAvatar, fitText, tryLoadImage } from './draw.js';

export const CARD_WIDTH = 1024;
export const CARD_HEIGHT = 450;
export const DEFAULT_CARD_COLOR = '#2B2D31';

const MAX_TEXT_WIDTH = 900;
const AVATAR_DIAMETER = 220;
const AVATAR_TOP = 40;
const RING_WIDTH = 6;

export interface GreetingCardOptions {
	title: string;
	subtitle: string;
	avatar: Buffer | null;
	background: Buffer | null;
}

const decoded = new WeakMap<Buffer, Image | null>();

/** Decodes a background once per cached Buffer instance (fetchBackground returns the same one). */
async function loadBackground(buffer: Buffer | null): Promise<Image | null> {
	if (!buffer) return null;
	if (decoded.has(buffer)) return decoded.get(buffer) ?? null;
	const image = await tryLoadImage(buffer);
	decoded.set(buffer, image);
	return image;
}

export async function renderGreetingCard(
	o: GreetingCardOptions,
): Promise<Buffer> {
	const canvas = createCanvas(CARD_WIDTH, CARD_HEIGHT);
	const ctx = canvas.getContext('2d');

	ctx.fillStyle = DEFAULT_CARD_COLOR;
	ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

	const background = await loadBackground(o.background);
	if (background && background.width > 0 && background.height > 0) {
		// Cover-crop: scale to fill the card, centered.
		const scale = Math.max(
			CARD_WIDTH / background.width,
			CARD_HEIGHT / background.height,
		);
		const w = background.width * scale;
		const h = background.height * scale;
		ctx.drawImage(
			background,
			(CARD_WIDTH - w) / 2,
			(CARD_HEIGHT - h) / 2,
			w,
			h,
		);
		ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
		ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
	}

	const cx = CARD_WIDTH / 2;
	const cy = AVATAR_TOP + AVATAR_DIAMETER / 2;
	const radius = AVATAR_DIAMETER / 2;

	drawRoundAvatar(
		ctx,
		await tryLoadImage(o.avatar),
		cx,
		cy,
		radius,
		RING_WIDTH,
	);

	ctx.textAlign = 'center';
	ctx.textBaseline = 'alphabetic';

	const title = fitText(ctx, o.title, 'bold', 56, MAX_TEXT_WIDTH);
	ctx.fillStyle = '#FFFFFF';
	ctx.fillText(title, cx, 360);

	const subtitle = fitText(ctx, o.subtitle, 'normal', 34, MAX_TEXT_WIDTH);
	ctx.fillStyle = '#C4C9CE';
	ctx.fillText(subtitle, cx, 410);

	return canvas.encode('png');
}
