import {
	createCanvas,
	type Image,
	loadImage,
	type SKRSContext2D,
} from '@napi-rs/canvas';

export const CARD_WIDTH = 1024;
export const CARD_HEIGHT = 450;
export const DEFAULT_CARD_COLOR = '#2B2D31';

const MAX_TEXT_WIDTH = 900;
const AVATAR_DIAMETER = 220;
const AVATAR_TOP = 40;
const RING_WIDTH = 6;
const FONT_FAMILY = 'sans-serif';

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
	const image = await tryLoad(buffer);
	decoded.set(buffer, image);
	return image;
}

async function tryLoad(buffer: Buffer | null): Promise<Image | null> {
	if (!buffer) return null;
	try {
		return await loadImage(buffer);
	} catch {
		return null;
	}
}

/** Sets the font and returns text that fits MAX_TEXT_WIDTH (shrinking, then trimming with an ellipsis). */
function fitText(
	ctx: SKRSContext2D,
	text: string,
	weight: string,
	maxSize: number,
): string {
	let size = maxSize;
	ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
	while (size > 32 && ctx.measureText(text).width > MAX_TEXT_WIDTH) {
		size -= 2;
		ctx.font = `${weight} ${Math.max(size, 32)}px ${FONT_FAMILY}`;
	}
	let out = text;
	while (out.length > 0 && ctx.measureText(out).width > MAX_TEXT_WIDTH) {
		out = `${out.slice(0, -2).trimEnd()}…`;
		if (out === '…') break;
	}
	return out;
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

	// White ring
	ctx.beginPath();
	ctx.arc(cx, cy, radius + RING_WIDTH, 0, Math.PI * 2);
	ctx.fillStyle = '#FFFFFF';
	ctx.fill();

	// Avatar (or gray placeholder circle)
	ctx.save();
	ctx.beginPath();
	ctx.arc(cx, cy, radius, 0, Math.PI * 2);
	ctx.closePath();
	ctx.clip();
	const avatar = await tryLoad(o.avatar);
	if (avatar) {
		ctx.drawImage(
			avatar,
			cx - radius,
			cy - radius,
			AVATAR_DIAMETER,
			AVATAR_DIAMETER,
		);
	} else {
		ctx.fillStyle = '#80848E';
		ctx.fillRect(cx - radius, cy - radius, AVATAR_DIAMETER, AVATAR_DIAMETER);
	}
	ctx.restore();

	ctx.textAlign = 'center';
	ctx.textBaseline = 'alphabetic';

	const title = fitText(ctx, o.title, 'bold', 56);
	ctx.fillStyle = '#FFFFFF';
	ctx.fillText(title, cx, 360);

	const subtitle = fitText(ctx, o.subtitle, 'normal', 34);
	ctx.fillStyle = '#C4C9CE';
	ctx.fillText(subtitle, cx, 410);

	return canvas.encode('png');
}
