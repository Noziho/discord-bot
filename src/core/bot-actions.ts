export type BotActionType = 'ban' | 'unban' | 'kick';

const WINDOW_MS = 30_000;
const actions = new Map<string, { caseNumber: number; at: number }>();

const keyOf = (guildId: string, userId: string, type: BotActionType) =>
	`${guildId}:${userId}:${type}`;

export function markBotAction(
	guildId: string,
	userId: string,
	type: BotActionType,
	caseNumber: number,
	now = Date.now(),
): void {
	actions.set(keyOf(guildId, userId, type), { caseNumber, at: now });
}

export function consumeBotAction(
	guildId: string,
	userId: string,
	type: BotActionType,
	now = Date.now(),
): number | null {
	const key = keyOf(guildId, userId, type);
	const entry = actions.get(key);
	if (!entry) return null;
	actions.delete(key);
	return now - entry.at <= WINDOW_MS ? entry.caseNumber : null;
}

export function resetBotActions(): void {
	actions.clear();
}
