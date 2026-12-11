import { and, asc, count, eq, inArray } from 'drizzle-orm';
import { UserError } from '../../core/errors.js';
import type { Db } from '../../db/index.js';
import {
	colorRole,
	reactionRole,
	rolePanel,
	rolePanelEntry,
} from '../../db/schema.js';

export type PanelType = 'buttons' | 'menu';
export type PanelMode = 'normal' | 'unique' | 'add_only';

export type RolePanel = {
	id: number;
	guildId: string;
	channelId: string;
	messageId: string;
	title: string;
	type: PanelType;
	mode: PanelMode;
};

export type PanelEntry = {
	id: number;
	panelId: number;
	roleId: string;
	emoji: string | null;
	label: string | null;
};

export type ReactionRole = {
	id: number;
	guildId: string;
	channelId: string;
	messageId: string;
	emojiKey: string;
	emoji: string;
	roleId: string;
};

export type ColorRole = {
	id: number;
	guildId: string;
	name: string;
	color: number;
	roleId: string;
};

export const MAX_PANEL_ENTRIES = 25;
export const MAX_REACTIONS_PER_MESSAGE = 20;
export const MAX_PALETTE = 24;

// Accepts either the root db or a transaction handle.
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

function toPanel(row: typeof rolePanel.$inferSelect): RolePanel {
	return {
		id: row.id,
		guildId: row.guildId,
		channelId: row.channelId,
		messageId: row.messageId,
		title: row.title,
		type: row.type,
		mode: row.mode,
	};
}

function toEntry(row: typeof rolePanelEntry.$inferSelect): PanelEntry {
	return {
		id: row.id,
		panelId: row.panelId,
		roleId: row.roleId,
		emoji: row.emoji,
		label: row.label,
	};
}

function toReactionRole(row: typeof reactionRole.$inferSelect): ReactionRole {
	return {
		id: row.id,
		guildId: row.guildId,
		channelId: row.channelId,
		messageId: row.messageId,
		emojiKey: row.emojiKey,
		emoji: row.emoji,
		roleId: row.roleId,
	};
}

function toColor(row: typeof colorRole.$inferSelect): ColorRole {
	return {
		id: row.id,
		guildId: row.guildId,
		name: row.name,
		color: row.color,
		roleId: row.roleId,
	};
}

// Panels

export function createPanel(db: Db, p: Omit<RolePanel, 'id'>): RolePanel {
	return toPanel(db.insert(rolePanel).values(p).returning().get());
}

export function getPanel(db: Db, id: number): RolePanel | null {
	const row = db.select().from(rolePanel).where(eq(rolePanel.id, id)).get();
	return row ? toPanel(row) : null;
}

export function getPanelByMessage(db: Db, messageId: string): RolePanel | null {
	const row = db
		.select()
		.from(rolePanel)
		.where(eq(rolePanel.messageId, messageId))
		.get();
	return row ? toPanel(row) : null;
}

export function listEntries(db: Db, panelId: number): PanelEntry[] {
	return db
		.select()
		.from(rolePanelEntry)
		.where(eq(rolePanelEntry.panelId, panelId))
		.orderBy(asc(rolePanelEntry.id))
		.all()
		.map(toEntry);
}

export function getEntry(db: Db, id: number): PanelEntry | null {
	const row = db
		.select()
		.from(rolePanelEntry)
		.where(eq(rolePanelEntry.id, id))
		.get();
	return row ? toEntry(row) : null;
}

export function addEntry(db: Db, e: Omit<PanelEntry, 'id'>): PanelEntry {
	return db.transaction((tx) => {
		const [existing] = tx
			.select({ n: count() })
			.from(rolePanelEntry)
			.where(eq(rolePanelEntry.panelId, e.panelId))
			.all();
		if ((existing?.n ?? 0) >= MAX_PANEL_ENTRIES) {
			throw new UserError(`This panel already has ${MAX_PANEL_ENTRIES} roles.`);
		}
		const dup = tx
			.select({ id: rolePanelEntry.id })
			.from(rolePanelEntry)
			.where(
				and(
					eq(rolePanelEntry.panelId, e.panelId),
					eq(rolePanelEntry.roleId, e.roleId),
				),
			)
			.get();
		if (dup) throw new UserError('That role is already on this panel.');
		return toEntry(tx.insert(rolePanelEntry).values(e).returning().get());
	});
}

export function removeEntry(db: Db, panelId: number, roleId: string): boolean {
	const rows = db
		.delete(rolePanelEntry)
		.where(
			and(
				eq(rolePanelEntry.panelId, panelId),
				eq(rolePanelEntry.roleId, roleId),
			),
		)
		.returning({ id: rolePanelEntry.id })
		.all();
	return rows.length > 0;
}

export function deleteEntry(db: Db, id: number): void {
	db.delete(rolePanelEntry).where(eq(rolePanelEntry.id, id)).run();
}

// Reaction roles

export function addReactionRole(
	db: Db,
	r: Omit<ReactionRole, 'id'>,
): ReactionRole {
	return db.transaction((tx) => {
		const [existing] = tx
			.select({ n: count() })
			.from(reactionRole)
			.where(eq(reactionRole.messageId, r.messageId))
			.all();
		if ((existing?.n ?? 0) >= MAX_REACTIONS_PER_MESSAGE) {
			throw new UserError(
				`This message already has ${MAX_REACTIONS_PER_MESSAGE} reaction roles.`,
			);
		}
		const dup = tx
			.select({ id: reactionRole.id })
			.from(reactionRole)
			.where(
				and(
					eq(reactionRole.messageId, r.messageId),
					eq(reactionRole.emojiKey, r.emojiKey),
				),
			)
			.get();
		if (dup) throw new UserError('That emoji is already used on this message.');
		return toReactionRole(tx.insert(reactionRole).values(r).returning().get());
	});
}

export function getReactionRole(
	db: Db,
	messageId: string,
	emojiKey: string,
): ReactionRole | null {
	const row = db
		.select()
		.from(reactionRole)
		.where(
			and(
				eq(reactionRole.messageId, messageId),
				eq(reactionRole.emojiKey, emojiKey),
			),
		)
		.get();
	return row ? toReactionRole(row) : null;
}

export function removeReactionRole(
	db: Db,
	guildId: string,
	messageId: string,
	emojiKey: string,
): ReactionRole | null {
	const row = db
		.delete(reactionRole)
		.where(
			and(
				eq(reactionRole.guildId, guildId),
				eq(reactionRole.messageId, messageId),
				eq(reactionRole.emojiKey, emojiKey),
			),
		)
		.returning()
		.get();
	return row ? toReactionRole(row) : null;
}

// Colors

function assertCanAddColorIn(db: Db | Tx, guildId: string, name: string): void {
	const [existing] = db
		.select({ n: count() })
		.from(colorRole)
		.where(eq(colorRole.guildId, guildId))
		.all();
	if ((existing?.n ?? 0) >= MAX_PALETTE) {
		throw new UserError(`The palette is full (${MAX_PALETTE} colors).`);
	}
	const wanted = name.toLowerCase();
	const dup = db
		.select({ name: colorRole.name })
		.from(colorRole)
		.where(eq(colorRole.guildId, guildId))
		.all()
		.some((r) => r.name.toLowerCase() === wanted);
	if (dup) throw new UserError('A color with that name already exists.');
}

export function assertCanAddColor(db: Db, guildId: string, name: string): void {
	assertCanAddColorIn(db, guildId, name);
}

export function addColor(db: Db, c: Omit<ColorRole, 'id'>): ColorRole {
	return db.transaction((tx) => {
		assertCanAddColorIn(tx, c.guildId, c.name);
		return toColor(tx.insert(colorRole).values(c).returning().get());
	});
}

export function listColors(db: Db, guildId: string): ColorRole[] {
	return db
		.select()
		.from(colorRole)
		.where(eq(colorRole.guildId, guildId))
		.orderBy(asc(colorRole.id))
		.all()
		.map(toColor);
}

export function getColor(db: Db, id: number): ColorRole | null {
	const row = db.select().from(colorRole).where(eq(colorRole.id, id)).get();
	return row ? toColor(row) : null;
}

export function removeColorByName(
	db: Db,
	guildId: string,
	name: string,
): ColorRole | null {
	const wanted = name.toLowerCase();
	return db.transaction((tx) => {
		const match = tx
			.select()
			.from(colorRole)
			.where(eq(colorRole.guildId, guildId))
			.orderBy(asc(colorRole.id))
			.all()
			.find((r) => r.name.toLowerCase() === wanted);
		if (!match) return null;
		tx.delete(colorRole).where(eq(colorRole.id, match.id)).run();
		return toColor(match);
	});
}

export function deleteColor(db: Db, id: number): void {
	db.delete(colorRole).where(eq(colorRole.id, id)).run();
}

// Cleanup

export function deleteByMessage(db: Db, messageId: string): void {
	db.transaction((tx) => {
		const panelIds = tx
			.select({ id: rolePanel.id })
			.from(rolePanel)
			.where(eq(rolePanel.messageId, messageId))
			.all()
			.map((r) => r.id);
		if (panelIds.length > 0) {
			tx.delete(rolePanelEntry)
				.where(inArray(rolePanelEntry.panelId, panelIds))
				.run();
		}
		tx.delete(rolePanel).where(eq(rolePanel.messageId, messageId)).run();
		tx.delete(reactionRole).where(eq(reactionRole.messageId, messageId)).run();
	});
}

export function deleteByRole(db: Db, guildId: string, roleId: string): void {
	db.transaction((tx) => {
		const panelIds = tx
			.select({ id: rolePanel.id })
			.from(rolePanel)
			.where(eq(rolePanel.guildId, guildId))
			.all()
			.map((r) => r.id);
		if (panelIds.length > 0) {
			tx.delete(rolePanelEntry)
				.where(
					and(
						inArray(rolePanelEntry.panelId, panelIds),
						eq(rolePanelEntry.roleId, roleId),
					),
				)
				.run();
		}
		tx.delete(reactionRole)
			.where(
				and(eq(reactionRole.guildId, guildId), eq(reactionRole.roleId, roleId)),
			)
			.run();
		tx.delete(colorRole)
			.where(and(eq(colorRole.guildId, guildId), eq(colorRole.roleId, roleId)))
			.run();
	});
}
