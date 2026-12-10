import { EmbedBuilder } from 'discord.js';
import { markBotAction } from '../../core/bot-actions.js';
import { formatDuration } from '../../core/duration.js';
import { COLORS } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import {
	checkHierarchy,
	type HierarchyInput,
	hierarchyMessage,
} from '../../core/permissions.js';
import { truncate } from '../../core/text.js';
import type { Db } from '../../db/index.js';
import { type CaseType, createCase, type ModCase } from './cases.js';

export type SanctionPlan = {
	guildId: string;
	type: CaseType;
	targetId: string;
	moderatorId: string;
	reason: string | null;
	durationSeconds?: number | null;
	/** null for unban and for a target absent from the server (ban by ID). */
	hierarchy: HierarchyInput | null;
	dmOnSanction: boolean;
	/** Used in the DM text. */
	serverName?: string;
	/** Guild owner id; enables the self/owner guard when `hierarchy` is null. */
	ownerId?: string;
};

export type SanctionEffects = {
	sendDm(text: string): Promise<void>;
	apply(auditReason: string): Promise<void>;
	logCase(c: ModCase): Promise<void>;
};

const DM_TYPES: CaseType[] = ['ban', 'kick', 'timeout', 'warn'];
const DEFAULT_REASON = 'No reason provided';

export async function runSanction(
	db: Db,
	plan: SanctionPlan,
	effects: SanctionEffects,
): Promise<ModCase> {
	if (plan.hierarchy) {
		const check = checkHierarchy(plan.hierarchy);
		if (!check.ok) throw new UserError(hierarchyMessage(check.reason));
	} else if (plan.type !== 'unban') {
		// Target not resolved as a member (e.g. ban by ID): still refuse self/owner.
		if (plan.targetId === plan.moderatorId)
			throw new UserError(hierarchyMessage('self'));
		if (plan.ownerId && plan.targetId === plan.ownerId)
			throw new UserError(hierarchyMessage('owner'));
	}

	if (plan.dmOnSanction && DM_TYPES.includes(plan.type)) {
		try {
			await effects.sendDm(
				sanctionDmText(
					plan.type,
					plan.serverName ?? 'the server',
					plan.reason,
					plan.durationSeconds,
				),
			);
		} catch {
			// DMs closed: ignored.
		}
	}

	await effects.apply(truncate(plan.reason ?? DEFAULT_REASON, 512));

	const created = createCase(db, {
		guildId: plan.guildId,
		type: plan.type,
		targetId: plan.targetId,
		moderatorId: plan.moderatorId,
		reason: plan.reason,
		durationSeconds: plan.durationSeconds ?? null,
	});

	if (plan.type === 'ban' || plan.type === 'unban' || plan.type === 'kick') {
		markBotAction(plan.guildId, plan.targetId, plan.type, created.caseNumber);
	}

	try {
		await effects.logCase(created);
	} catch {
		// Mod log channel failure must not undo the sanction.
	}
	return created;
}

export function sanctionDmText(
	type: CaseType,
	serverName: string,
	reason: string | null,
	durationSeconds?: number | null,
): string {
	const server = `**${serverName}**`;
	const why = `Reason: ${reason ?? DEFAULT_REASON}`;
	switch (type) {
		case 'ban':
			return `You have been banned from ${server}. ${why}`;
		case 'kick':
			return `You have been kicked from ${server}. ${why}`;
		case 'timeout':
			return `You have been timed out in ${server}${
				durationSeconds ? ` for ${formatDuration(durationSeconds)}` : ''
			}. ${why}`;
		case 'warn':
			return `You have received a warning in ${server}. ${why}`;
		default:
			return `A moderation action was taken against you in ${server}. ${why}`;
	}
}

const TYPE_LABELS: Record<CaseType, string> = {
	ban: 'Ban',
	unban: 'Unban',
	kick: 'Kick',
	timeout: 'Timeout',
	untimeout: 'Untimeout',
	warn: 'Warn',
	unwarn: 'Unwarn',
	clear: 'Clear',
};

export function caseEmbed(c: ModCase): EmbedBuilder {
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(`Case #${c.caseNumber} — ${TYPE_LABELS[c.type]}`)
		.setTimestamp(c.createdAt);
	if (c.targetId) {
		embed.addFields({
			name: 'Member',
			value: `<@${c.targetId}> (${c.targetId})`,
		});
	}
	embed.addFields(
		{ name: 'Moderator', value: `<@${c.moderatorId}>` },
		{ name: 'Reason', value: truncate(c.reason ?? DEFAULT_REASON, 1024) },
	);
	if (c.durationSeconds) {
		embed.addFields({
			name: 'Duration',
			value: formatDuration(c.durationSeconds),
		});
	}
	return embed;
}
