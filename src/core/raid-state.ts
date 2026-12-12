// Shared in-memory raid flag: protection sets it, welcome reads it.
const raids = new Map<string, number>();

export function markRaid(guildId: string, until: number): void {
	raids.set(guildId, until);
}

export function isRaidActive(guildId: string, now = Date.now()): boolean {
	const until = raids.get(guildId);
	if (until === undefined) return false;
	if (now < until) return true;
	raids.delete(guildId);
	return false;
}

export function resetRaidState(): void {
	raids.clear();
}
