import { and, count, eq, inArray, sql } from 'drizzle-orm';
import { UserError } from '../../core/errors.js';
import type { Db } from '../../db/index.js';
import { automation } from '../../db/schema.js';
import {
	type Action,
	type Condition,
	MAX_ACTIONS,
	MAX_CONDITIONS,
	parseActions,
	parseConditions,
	type Trigger,
} from './rules.js';

export const MAX_AUTOMATIONS = 25;

export type AutomationRow = Omit<
	typeof automation.$inferSelect,
	'conditions' | 'actions'
> & { conditions: Condition[]; actions: Action[] };

type Raw = typeof automation.$inferSelect;

function parsed(r: Raw): AutomationRow {
	return {
		...r,
		conditions: parseConditions(r.conditions),
		actions: parseActions(r.actions),
	};
}

const named = (guildId: string, name: string) =>
	and(
		eq(automation.guildId, guildId),
		sql`lower(${automation.name}) = lower(${name})`,
	);

export function createAutomation(
	db: Db,
	input: {
		guildId: string;
		name: string;
		trigger: Trigger;
		triggerRoleId: string | null;
	},
): void {
	db.transaction((tx) => {
		const n =
			tx
				.select({ n: count() })
				.from(automation)
				.where(eq(automation.guildId, input.guildId))
				.get()?.n ?? 0;
		if (n >= MAX_AUTOMATIONS) {
			throw new UserError(
				`You can have at most ${MAX_AUTOMATIONS} automations.`,
			);
		}
		const dup = tx
			.select({ id: automation.id })
			.from(automation)
			.where(named(input.guildId, input.name))
			.get();
		if (dup) {
			throw new UserError('An automation with this name already exists.');
		}
		tx.insert(automation).values(input).run();
	});
}

export function getAutomation(
	db: Db,
	guildId: string,
	name: string,
): AutomationRow | null {
	const r = db.select().from(automation).where(named(guildId, name)).get();
	return r ? parsed(r) : null;
}

function append<K extends 'conditions' | 'actions'>(
	db: Db,
	guildId: string,
	name: string,
	key: K,
	item: Condition | Action,
	max: number,
	label: string,
): void {
	db.transaction((tx) => {
		const r = tx.select().from(automation).where(named(guildId, name)).get();
		if (!r) throw new UserError('Automation not found.');
		const list: unknown[] =
			key === 'conditions'
				? parseConditions(r.conditions)
				: parseActions(r.actions);
		if (list.length >= max) {
			throw new UserError(`An automation can have at most ${max} ${label}.`);
		}
		tx.update(automation)
			.set({ [key]: JSON.stringify([...list, item]) })
			.where(eq(automation.id, r.id))
			.run();
	});
}

export function addCondition(
	db: Db,
	guildId: string,
	name: string,
	c: Condition,
): void {
	append(db, guildId, name, 'conditions', c, MAX_CONDITIONS, 'conditions');
}

export function addAction(
	db: Db,
	guildId: string,
	name: string,
	a: Action,
): void {
	append(db, guildId, name, 'actions', a, MAX_ACTIONS, 'actions');
}

export function setEnabled(
	db: Db,
	guildId: string,
	name: string,
	on: boolean,
): void {
	const n = db
		.update(automation)
		.set({ enabled: on })
		.where(named(guildId, name))
		.returning()
		.all().length;
	if (n === 0) throw new UserError('Automation not found.');
}

export function deleteAutomation(
	db: Db,
	guildId: string,
	name: string,
): boolean {
	return (
		db.delete(automation).where(named(guildId, name)).returning().all().length >
		0
	);
}

export function listAutomations(db: Db, guildId: string): AutomationRow[] {
	return db
		.select()
		.from(automation)
		.where(eq(automation.guildId, guildId))
		.all()
		.map(parsed);
}

export function enabledFor(
	db: Db,
	guildId: string,
	trigger: Trigger,
): AutomationRow[] {
	return db
		.select()
		.from(automation)
		.where(
			and(
				eq(automation.guildId, guildId),
				eq(automation.trigger, trigger),
				eq(automation.enabled, true),
			),
		)
		.all()
		.map(parsed);
}

/** Guilds with an enabled role-added or role-removed automation. */
export function guildsWithRoleTriggers(db: Db): string[] {
	return db
		.selectDistinct({ guildId: automation.guildId })
		.from(automation)
		.where(
			and(
				inArray(automation.trigger, ['role-added', 'role-removed']),
				eq(automation.enabled, true),
			),
		)
		.all()
		.map((r) => r.guildId);
}
