/** XP required to go from `level` to `level + 1`. */
export function xpToNext(level: number): number {
	return 5 * level ** 2 + 50 * level + 100;
}

export type LevelProgress = {
	level: number;
	xpIntoLevel: number;
	xpForNext: number;
};

/** Derives the level and progress from a total XP amount (negative counts as 0). */
export function levelFromXp(totalXp: number): LevelProgress {
	let remaining = Math.max(0, totalXp);
	let level = 0;
	while (remaining >= xpToNext(level)) {
		remaining -= xpToNext(level);
		level++;
	}
	return { level, xpIntoLevel: remaining, xpForNext: xpToNext(level) };
}
