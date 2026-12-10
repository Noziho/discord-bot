import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { asc, count, eq } from 'drizzle-orm';
import { UserError } from '../../core/errors.js';
import { truncate } from '../../core/text.js';
import type { Db } from '../../db/index.js';
import { customEmbed, embedButton } from '../../db/schema.js';

export const MAX_BUTTONS_PER_MESSAGE = 5;

export type EmbedButton = {
	id: number;
	guildId: string;
	channelId: string;
	messageId: string;
	label: string;
	response: string;
};

function toEmbedButton(row: typeof embedButton.$inferSelect): EmbedButton {
	return {
		id: row.id,
		guildId: row.guildId,
		channelId: row.channelId,
		messageId: row.messageId,
		label: row.label,
		response: row.response,
	};
}

export function addEmbedButton(
	db: Db,
	b: Omit<EmbedButton, 'id'>,
): EmbedButton {
	return db.transaction((tx) => {
		const [existing] = tx
			.select({ n: count() })
			.from(embedButton)
			.where(eq(embedButton.messageId, b.messageId))
			.all();
		if ((existing?.n ?? 0) >= MAX_BUTTONS_PER_MESSAGE) {
			throw new UserError(
				`This message already has ${MAX_BUTTONS_PER_MESSAGE} buttons.`,
			);
		}
		return toEmbedButton(tx.insert(embedButton).values(b).returning().get());
	});
}

export function removeEmbedButton(db: Db, id: number): void {
	db.delete(embedButton).where(eq(embedButton.id, id)).run();
}

/** Marks a message as created by /embed create. */
export function recordCustomEmbed(
	db: Db,
	e: { guildId: string; channelId: string; messageId: string },
): void {
	db.insert(customEmbed).values(e).onConflictDoNothing().run();
}

export function isCustomEmbed(db: Db, messageId: string): boolean {
	return !!db
		.select({ id: customEmbed.messageId })
		.from(customEmbed)
		.where(eq(customEmbed.messageId, messageId))
		.get();
}

export function listEmbedButtons(db: Db, messageId: string): EmbedButton[] {
	return db
		.select()
		.from(embedButton)
		.where(eq(embedButton.messageId, messageId))
		.orderBy(asc(embedButton.id))
		.all()
		.map(toEmbedButton);
}

export function getEmbedButton(db: Db, id: number): EmbedButton | null {
	const row = db.select().from(embedButton).where(eq(embedButton.id, id)).get();
	return row ? toEmbedButton(row) : null;
}

export function buttonRow(
	buttons: EmbedButton[],
): ActionRowBuilder<ButtonBuilder> | null {
	if (buttons.length === 0) return null;
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		buttons.map((b) =>
			new ButtonBuilder()
				.setCustomId(`embed:btn:${b.id}`)
				.setLabel(truncate(b.label, 80))
				.setStyle(ButtonStyle.Secondary),
		),
	);
}
