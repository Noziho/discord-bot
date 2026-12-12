import { createCooldown } from '../../core/cooldown.js';
import { parseEmojiInput } from '../../core/emoji.js';
import { type AutomationTrigger, automationTriggers } from '../../db/schema.js';

export const TRIGGERS = automationTriggers;
export type Trigger = AutomationTrigger;

export type Condition =
	| { type: 'channel'; channelId: string }
	| { type: 'has-role'; roleId: string }
	| { type: 'lacks-role'; roleId: string }
	| { type: 'contains'; text: string }
	| { type: 'emoji'; emoji: string };

export type Action =
	| { type: 'send'; channelId: string; text: string }
	| { type: 'dm'; text: string }
	| { type: 'add-role'; roleId: string }
	| { type: 'remove-role'; roleId: string }
	| { type: 'react'; emoji: string }
	| { type: 'delete' }
	| { type: 'timeout'; seconds: number };

export const MAX_CONDITIONS = 3;
export const MAX_ACTIONS = 3;
export const RUN_GATE_MS = 5_000;

/** One run per automation and member every RUN_GATE_MS, so rules cannot loop. */
export function createRunGate(): {
	tryRun(automationId: number, userId: string, now: number): boolean;
} {
	const cd = createCooldown(RUN_GATE_MS);
	return {
		tryRun: (id, userId, now) => cd.tryConsume(`${id}:${userId}`, now).ok,
	};
}

export function conditionAllowed(
	trigger: Trigger,
	type: Condition['type'],
): boolean {
	switch (type) {
		case 'channel':
			return ['message', 'reaction', 'voice-join', 'voice-leave'].includes(
				trigger,
			);
		case 'has-role':
		case 'lacks-role':
			return true;
		case 'contains':
			return trigger === 'message';
		case 'emoji':
			return trigger === 'reaction';
	}
}

export function actionAllowed(trigger: Trigger, type: Action['type']): boolean {
	if (type === 'react') return trigger === 'message' || trigger === 'reaction';
	if (type === 'delete') return trigger === 'message';
	return true;
}

export type Facts = {
	channelId: string | null;
	roleIds: ReadonlySet<string>;
	content: string | null;
	emojiKey: string | null;
};

function met(c: Condition, facts: Facts): boolean {
	switch (c.type) {
		case 'channel':
			return facts.channelId === c.channelId;
		case 'has-role':
			return facts.roleIds.has(c.roleId);
		case 'lacks-role':
			return !facts.roleIds.has(c.roleId);
		case 'contains':
			return (
				facts.content?.toLowerCase().includes(c.text.toLowerCase()) ?? false
			);
		case 'emoji': {
			const key = parseEmojiInput(c.emoji)?.key;
			return key !== undefined && facts.emojiKey === key;
		}
	}
}

export function conditionsMet(conditions: Condition[], facts: Facts): boolean {
	return conditions.every((c) => met(c, facts));
}

// Required fields per type: s = string, n = number.
const CONDITION_FIELDS: Record<Condition['type'], Record<string, 's' | 'n'>> = {
	channel: { channelId: 's' },
	'has-role': { roleId: 's' },
	'lacks-role': { roleId: 's' },
	contains: { text: 's' },
	emoji: { emoji: 's' },
};
const ACTION_FIELDS: Record<Action['type'], Record<string, 's' | 'n'>> = {
	send: { channelId: 's', text: 's' },
	dm: { text: 's' },
	'add-role': { roleId: 's' },
	'remove-role': { roleId: 's' },
	react: { emoji: 's' },
	delete: {},
	timeout: { seconds: 'n' },
};

function parseList<T>(
	json: string,
	fields: Record<string, Record<string, 's' | 'n'>>,
): T[] {
	let data: unknown;
	try {
		data = JSON.parse(json);
	} catch {
		return [];
	}
	if (!Array.isArray(data)) return [];
	return data.filter((e): e is T => {
		if (typeof e !== 'object' || e === null) return false;
		const o = e as Record<string, unknown>;
		const spec =
			typeof o.type === 'string' && Object.hasOwn(fields, o.type)
				? fields[o.type]
				: undefined;
		if (!spec) return false;
		return Object.entries(spec).every(([k, t]) =>
			t === 's' ? typeof o[k] === 'string' : typeof o[k] === 'number',
		);
	});
}

export function parseConditions(json: string): Condition[] {
	return parseList<Condition>(json, CONDITION_FIELDS);
}

export function parseActions(json: string): Action[] {
	return parseList<Action>(json, ACTION_FIELDS);
}
