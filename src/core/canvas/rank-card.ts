import { createCanvas } from '@napi-rs/canvas';
import { drawRoundAvatar, fitText, tryLoadImage } from './draw.js';

export const RANK_CARD_WIDTH = 934;
export const RANK_CARD_HEIGHT = 282;

const BACKGROUND = '#2B2D31';
const BAR_TRACK = '#484B51';
const BAR_FILL = '#5865F2';
const AVATAR_RADIUS = 80;
const RING_WIDTH = 5;
const AVATAR_CX = 40 + RING_WIDTH + AVATAR_RADIUS;
const TEXT_LEFT = 270;
const TEXT_RIGHT = RANK_CARD_WIDTH - 40;
const BAR_Y = 190;
const BAR_HEIGHT = 36;

export interface RankCardOptions {
	username: string;
	avatar: Buffer | null;
	level: number;
	rank: number | null;
	xpIntoLevel: number;
	xpForNext: number;
}

const fmt = (n: number) => n.toLocaleString('en-US');

export async function renderRankCard(o: RankCardOptions): Promise<Buffer> {
	const canvas = createCanvas(RANK_CARD_WIDTH, RANK_CARD_HEIGHT);
	const ctx = canvas.getContext('2d');

	ctx.fillStyle = BACKGROUND;
	ctx.fillRect(0, 0, RANK_CARD_WIDTH, RANK_CARD_HEIGHT);

	drawRoundAvatar(
		ctx,
		await tryLoadImage(o.avatar),
		AVATAR_CX,
		RANK_CARD_HEIGHT / 2,
		AVATAR_RADIUS,
		RING_WIDTH,
	);

	ctx.textBaseline = 'alphabetic';

	// Username
	ctx.textAlign = 'left';
	const name = fitText(ctx, o.username, 'bold', 44, TEXT_RIGHT - TEXT_LEFT, 24);
	ctx.fillStyle = '#FFFFFF';
	ctx.fillText(name, TEXT_LEFT, 90);

	// Level and rank
	ctx.font = 'bold 30px sans-serif';
	ctx.fillStyle = '#C4C9CE';
	ctx.fillText(`Level ${fmt(o.level)}`, TEXT_LEFT, 140);
	const levelWidth = ctx.measureText(`Level ${fmt(o.level)}`).width;
	ctx.font = 'normal 30px sans-serif';
	ctx.fillText(
		o.rank === null ? 'Unranked' : `Rank #${fmt(o.rank)}`,
		TEXT_LEFT + levelWidth + 30,
		140,
	);

	// Progress bar
	const barWidth = TEXT_RIGHT - TEXT_LEFT;
	const ratio =
		o.xpForNext > 0 ? Math.min(1, Math.max(0, o.xpIntoLevel / o.xpForNext)) : 0;
	ctx.fillStyle = BAR_TRACK;
	ctx.beginPath();
	ctx.roundRect(TEXT_LEFT, BAR_Y, barWidth, BAR_HEIGHT, BAR_HEIGHT / 2);
	ctx.fill();
	const fillWidth = barWidth * ratio;
	if (fillWidth > 0) {
		ctx.fillStyle = BAR_FILL;
		ctx.beginPath();
		ctx.roundRect(
			TEXT_LEFT,
			BAR_Y,
			Math.max(fillWidth, BAR_HEIGHT),
			BAR_HEIGHT,
			BAR_HEIGHT / 2,
		);
		ctx.fill();
	}

	// XP text
	ctx.textAlign = 'right';
	ctx.font = 'normal 24px sans-serif';
	ctx.fillStyle = '#C4C9CE';
	ctx.fillText(
		`${fmt(o.xpIntoLevel)} / ${fmt(o.xpForNext)} XP`,
		TEXT_RIGHT,
		BAR_Y + BAR_HEIGHT + 36,
	);

	return canvas.encode('png');
}
