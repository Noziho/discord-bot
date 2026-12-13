import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { niceMax } from '../chart-scale.js';
import { FONT_FAMILY, fitText } from './draw.js';

export const STATS_CHART_WIDTH = 1000;
export const STATS_CHART_HEIGHT = 700;

const BACKGROUND = '#2B2D31';
const GRID = '#484B51';
const TEXT = '#C4C9CE';
const COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact' });
const PANEL_W = 460;
const PANEL_H = 285;
const PLOT_LEFT = 60;
const PLOT_TOP = 40;
const PLOT_H = 195;

/** Gridline values 0..top (top is a niceMax result): 2 to 6 ticks. */
export function axisTicks(top: number): number[] {
	const step = niceMax(top / 5);
	const ticks: number[] = [];
	for (let v = 0; v <= top; v += step) ticks.push(v);
	return ticks;
}

export interface StatsChartOptions {
	title: string;
	days: string[];
	series: { label: string; color: string; values: number[] }[];
}

function drawPanel(
	ctx: SKRSContext2D,
	x0: number,
	y0: number,
	days: string[],
	s: StatsChartOptions['series'][number],
): void {
	const total = s.values.reduce((a, b) => a + b, 0);
	const top = niceMax(Math.max(0, ...s.values));
	const plotW = PANEL_W - PLOT_LEFT - 10;
	const plotY = y0 + PLOT_TOP;

	ctx.textBaseline = 'alphabetic';
	ctx.textAlign = 'left';
	ctx.fillStyle = '#FFFFFF';
	ctx.font = `bold 22px ${FONT_FAMILY}`;
	ctx.fillText(`${s.label} — ${total.toLocaleString('en-US')}`, x0, y0 + 20);

	ctx.font = `normal 14px ${FONT_FAMILY}`;
	ctx.textAlign = 'right';
	ctx.lineWidth = 1;
	for (const v of axisTicks(top)) {
		const y = plotY + PLOT_H - (PLOT_H * v) / top;
		ctx.strokeStyle = GRID;
		ctx.beginPath();
		ctx.moveTo(x0 + PLOT_LEFT, y);
		ctx.lineTo(x0 + PLOT_LEFT + plotW, y);
		ctx.stroke();
		ctx.fillStyle = TEXT;
		ctx.fillText(COMPACT.format(v), x0 + PLOT_LEFT - 8, y + 5);
	}

	const slot = plotW / days.length;
	const barW = Math.max(1, slot * 0.7);
	ctx.fillStyle = s.color;
	s.values.forEach((v, n) => {
		const h = (PLOT_H * v) / top;
		if (h > 0) {
			ctx.fillRect(
				x0 + PLOT_LEFT + n * slot + (slot - barW) / 2,
				plotY + PLOT_H - h,
				barW,
				h,
			);
		}
	});

	ctx.fillStyle = TEXT;
	ctx.textAlign = 'left';
	ctx.fillText(days[0]?.slice(5) ?? '', x0 + PLOT_LEFT, plotY + PLOT_H + 22);
	ctx.textAlign = 'right';
	ctx.fillText(
		days[days.length - 1]?.slice(5) ?? '',
		x0 + PLOT_LEFT + plotW,
		plotY + PLOT_H + 22,
	);
}

export async function renderStatsChart(o: StatsChartOptions): Promise<Buffer> {
	const canvas = createCanvas(STATS_CHART_WIDTH, STATS_CHART_HEIGHT);
	const ctx = canvas.getContext('2d');
	ctx.fillStyle = BACKGROUND;
	ctx.fillRect(0, 0, STATS_CHART_WIDTH, STATS_CHART_HEIGHT);

	ctx.textBaseline = 'alphabetic';
	ctx.textAlign = 'left';
	const title = fitText(ctx, o.title, 'bold', 32, STATS_CHART_WIDTH - 60, 18);
	ctx.fillStyle = '#FFFFFF';
	ctx.fillText(title, 30, 46);

	o.series.slice(0, 4).forEach((s, n) => {
		drawPanel(
			ctx,
			30 + (n % 2) * (PANEL_W + 20),
			80 + Math.floor(n / 2) * (PANEL_H + 15),
			o.days,
			s,
		);
	});

	return canvas.encode('png');
}
