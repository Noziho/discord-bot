/** Smallest "round" number (1, 2 or 5 x 10^n) that is >= max; 1 for max <= 0. */
export function niceMax(max: number): number {
	if (max <= 1) return 1;
	const pow = 10 ** Math.floor(Math.log10(max));
	for (const m of [1, 2, 5, 10]) {
		if (m * pow >= max) return m * pow;
	}
	return 10 * pow;
}
