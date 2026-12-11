import { type Image, loadImage, type SKRSContext2D } from '@napi-rs/canvas';

export const FONT_FAMILY = 'sans-serif';

/** Decodes an image buffer, returning null when missing or unreadable. */
export async function tryLoadImage(
	buffer: Buffer | null,
): Promise<Image | null> {
	if (!buffer) return null;
	try {
		return await loadImage(buffer);
	} catch {
		return null;
	}
}

/**
 * Sets the font and returns text that fits maxWidth (shrinking down to minSize,
 * then trimming with an ellipsis).
 */
export function fitText(
	ctx: SKRSContext2D,
	text: string,
	weight: string,
	maxSize: number,
	maxWidth: number,
	minSize = 32,
): string {
	let size = maxSize;
	ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
	while (size > minSize && ctx.measureText(text).width > maxWidth) {
		size -= 2;
		ctx.font = `${weight} ${Math.max(size, minSize)}px ${FONT_FAMILY}`;
	}
	let out = text;
	while (out.length > 0 && ctx.measureText(out).width > maxWidth) {
		out = `${out.slice(0, -2).trimEnd()}…`;
		if (out === '…') break;
	}
	return out;
}

/** Draws a white ring around a circular avatar (or a gray placeholder disc). */
export function drawRoundAvatar(
	ctx: SKRSContext2D,
	avatar: Image | null,
	cx: number,
	cy: number,
	radius: number,
	ringWidth: number,
): void {
	ctx.beginPath();
	ctx.arc(cx, cy, radius + ringWidth, 0, Math.PI * 2);
	ctx.fillStyle = '#FFFFFF';
	ctx.fill();

	ctx.save();
	ctx.beginPath();
	ctx.arc(cx, cy, radius, 0, Math.PI * 2);
	ctx.closePath();
	ctx.clip();
	const diameter = radius * 2;
	if (avatar) {
		ctx.drawImage(avatar, cx - radius, cy - radius, diameter, diameter);
	} else {
		ctx.fillStyle = '#80848E';
		ctx.fillRect(cx - radius, cy - radius, diameter, diameter);
	}
	ctx.restore();
}
