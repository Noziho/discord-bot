export const MAX_TIMEOUT_SECONDS = 2_419_200;

const UNIT_SECONDS: Record<string, number> = {
	s: 1,
	m: 60,
	h: 3600,
	d: 86_400,
	j: 86_400,
	w: 604_800,
};

export function parseDuration(input: string): number | null {
	const text = input.replace(/\s+/g, '').toLowerCase();
	if (!/^(\d+[smhdjw])+$/.test(text)) return null;
	let total = 0;
	for (const [, amount, unit] of text.matchAll(/(\d+)([smhdjw])/g)) {
		total += Number(amount) * (UNIT_SECONDS[unit as string] as number);
	}
	return total > 0 ? total : null;
}

export function formatDuration(seconds: number): string {
	const parts: string[] = [];
	let rest = Math.max(0, Math.floor(seconds));
	for (const [label, size] of [
		['d', 86_400],
		['h', 3600],
		['m', 60],
		['s', 1],
	] as const) {
		const value = Math.floor(rest / size);
		rest -= value * size;
		if (value > 0) parts.push(`${value}${label}`);
	}
	return parts.length > 0 ? parts.join(' ') : '0s';
}
