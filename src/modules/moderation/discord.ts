import {
	type ChatInputCommandInteraction,
	DiscordAPIError,
	type Guild,
	type GuildMember,
	MessageFlags,
	PermissionsBitField,
	type User,
} from 'discord.js';
import { successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext } from '../../core/module.js';
import {
	checkHierarchy,
	type HierarchyInput,
	hierarchyMessage,
} from '../../core/permissions.js';
import { getGuildConfig } from '../../db/guild-config.js';
import type { CaseType, ModCase } from '../../db/mod-cases.js';
import { caseEmbed, runSanction, type SanctionEffects } from './sanction.js';

export type GuildContext = {
	guild: Guild;
	actor: GuildMember;
	me: GuildMember;
};

export async function requireGuildContext(
	i: ChatInputCommandInteraction,
): Promise<GuildContext> {
	const guild = i.guild;
	if (!guild) throw new UserError('This command only works in a server.');
	const [actor, me] = await Promise.all([
		guild.members.fetch(i.user.id),
		guild.members.fetchMe(),
	]);
	return { guild, actor, me };
}

const UNKNOWN_MEMBER = 10007;
const UNKNOWN_USER = 10013;

/** Null only when the member is genuinely absent; other errors propagate. */
export async function fetchMember(
	guild: Guild,
	userId: string,
): Promise<GuildMember | null> {
	try {
		return await guild.members.fetch(userId);
	} catch (error) {
		if (
			error instanceof DiscordAPIError &&
			(error.code === UNKNOWN_MEMBER || error.code === UNKNOWN_USER)
		) {
			return null;
		}
		throw error;
	}
}

export async function ensureDeferred(
	i: ChatInputCommandInteraction,
): Promise<void> {
	if (!i.deferred && !i.replied) {
		await i.deferReply({ flags: MessageFlags.Ephemeral });
	}
}

export function buildHierarchy(
	g: GuildContext,
	target: GuildMember,
): HierarchyInput {
	return {
		actorId: g.actor.id,
		actorTopPosition: g.actor.roles.highest.position,
		actorIsOwner: g.actor.id === g.guild.ownerId,
		targetId: target.id,
		targetTopPosition: target.roles.highest.position,
		ownerId: g.guild.ownerId,
		botTopPosition: g.me.roles.highest.position,
	};
}

function humanizePermission(native: bigint): string {
	const name = new PermissionsBitField(native).toArray()[0] ?? 'required';
	return name.replace(/([a-z])([A-Z])/g, '$1 $2');
}

export function assertBotPermission(
	permissions: Readonly<PermissionsBitField>,
	native: bigint,
): void {
	if (!permissions.has(native)) {
		throw new UserError(
			`I am missing the "${humanizePermission(native)}" permission.`,
		);
	}
}

export async function postCaseToModLog(
	ctx: BotContext,
	guild: Guild,
	c: ModCase,
): Promise<void> {
	const channelId = getGuildConfig(ctx.db, guild.id).modLogChannelId;
	if (!channelId) return;
	const channel = await guild.channels.fetch(channelId).catch(() => null);
	if (!channel?.isTextBased()) return;
	await channel.send({ embeds: [caseEmbed(c)] });
}

export type MemberSanctionOptions = {
	type: CaseType;
	/** Past-tense phrase used in the reply: "Case #1: <@x> has been <verb>." */
	verb: string;
	user: User;
	reason: string | null;
	durationSeconds?: number | null;
	/** Native permission the bot needs, if any. */
	botPermission?: bigint;
	/** When the target is absent: true → UserError, false → proceed without hierarchy (ban by ID). */
	requireMember: boolean;
	apply(
		auditReason: string,
		member: GuildMember | null,
		guild: Guild,
	): Promise<void>;
	sendDm?: boolean;
};

function canSanction(member: GuildMember, type: CaseType): boolean {
	switch (type) {
		case 'timeout':
		case 'untimeout':
			return member.moderatable;
		case 'kick':
			return member.kickable;
		case 'ban':
			return member.bannable;
		default:
			return true;
	}
}

export async function sanctionMember(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	opts: MemberSanctionOptions,
): Promise<ModCase> {
	await ensureDeferred(i);
	const g = await requireGuildContext(i);
	const member = await fetchMember(g.guild, opts.user.id);
	if (!member && opts.requireMember) {
		throw new UserError('This member is not in the server.');
	}
	if (opts.botPermission !== undefined) {
		assertBotPermission(g.me.permissions, opts.botPermission);
	}
	// Hierarchy first so self/owner get their specific message, not the generic one below.
	const hierarchy = member ? buildHierarchy(g, member) : null;
	const check = hierarchy ? checkHierarchy(hierarchy) : null;
	if (check && !check.ok) throw new UserError(hierarchyMessage(check.reason));
	// Pre-flight before any side effect (DM): Discord refuses some sanctions
	// that role positions alone don't predict (e.g. timing out an Administrator).
	if (member && !canSanction(member, opts.type)) {
		throw new UserError(
			"I can't sanction this member (they may have higher permissions than me).",
		);
	}
	const config = getGuildConfig(ctx.db, g.guild.id);
	const effects: SanctionEffects = {
		sendDm: async (text) => {
			await opts.user.send(text);
		},
		apply: (auditReason) => opts.apply(auditReason, member, g.guild),
		logCase: (c) => postCaseToModLog(ctx, g.guild, c),
	};
	const created = await runSanction(
		ctx.db,
		{
			guildId: g.guild.id,
			type: opts.type,
			targetId: opts.user.id,
			moderatorId: i.user.id,
			reason: opts.reason,
			durationSeconds: opts.durationSeconds ?? null,
			hierarchy,
			dmOnSanction: config.dmOnSanction && opts.sendDm !== false,
			serverName: g.guild.name,
			ownerId: g.guild.ownerId,
		},
		effects,
	);
	await replyCase(i, created, opts.user.id, opts.verb);
	return created;
}

export async function replyCase(
	i: ChatInputCommandInteraction,
	c: ModCase,
	userId: string,
	verb: string,
): Promise<void> {
	await ensureDeferred(i);
	await i.editReply({
		embeds: [
			successEmbed(`Case #${c.caseNumber}: <@${userId}> has been ${verb}.`),
		],
	});
}
