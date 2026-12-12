import {
	type ButtonInteraction,
	type GuildMember,
	MessageFlags,
	type ModalSubmitInteraction,
} from 'discord.js';
import { apiCode } from '../../core/api-errors.js';
import { assignableIn } from '../../core/assignable-roles.js';
import { successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext } from '../../core/module.js';
import { hasLevel } from '../../core/permissions.js';
import { actorFromInteraction } from '../../core/registry.js';
import { getGuildConfig } from '../../db/guild-config.js';
import { decisionDm, reasonModal, submissionEmbed } from './rules.js';
import {
	decideSubmission,
	getApplication,
	getSubmission,
	type Submission,
} from './store.js';

const GONE = 'This application no longer exists.';
const HANDLED = 'This application has already been handled.';
const OWN = "You can't review your own application.";
const STAFF_ONLY = 'Only staff can review applications.';

type Kind = 'accept' | 'reject';

function isStaff(
	i: ButtonInteraction<'cached'> | ModalSubmitInteraction<'cached'>,
	ctx: BotContext,
): boolean {
	return hasLevel(
		actorFromInteraction(i),
		getGuildConfig(ctx.db, i.guildId),
		'moderator',
	);
}

export async function askDecision(
	i: ButtonInteraction,
	ctx: BotContext,
	kind: Kind,
	submissionId: number,
): Promise<void> {
	if (!i.inCachedGuild()) throw new UserError(GONE);
	if (!isStaff(i, ctx)) throw new UserError(STAFF_ONLY);
	const submission = getSubmission(ctx.db, i.guildId, submissionId);
	if (!submission || submission.messageId !== i.message?.id) {
		throw new UserError(GONE);
	}
	if (submission.userId === i.user.id) throw new UserError(OWN);
	if (submission.status !== 'pending') throw new UserError(HANDLED);
	await i.showModal(reasonModal(kind, submissionId));
}

async function giveRole(
	i: ModalSubmitInteraction<'cached'>,
	ctx: BotContext,
	submission: Submission,
	roleId: string,
	notes: string[],
): Promise<void> {
	const noMember = 'The member is no longer on the server.';
	const noRole =
		"The role could not be given: it no longer exists or I can't give it.";
	try {
		let member: GuildMember;
		try {
			member = await i.guild.members.fetch(submission.userId);
		} catch (err) {
			if (apiCode(err) === 10007) {
				notes.push(noMember);
			} else {
				ctx.logger.warn({ err }, 'could not fetch the applicant member');
				notes.push("I couldn't check the member, so the role was not given.");
			}
			return;
		}
		const me = i.guild.members.me ?? (await i.guild.members.fetchMe());
		if (!assignableIn(i.guild, me, [roleId]).includes(roleId)) {
			notes.push(noRole);
			return;
		}
		await member.roles.add(roleId, 'Application accepted');
	} catch (err) {
		ctx.logger.warn({ err, roleId }, 'could not give the application role');
		notes.push(noRole);
	}
}

export async function decide(
	i: ModalSubmitInteraction,
	ctx: BotContext,
	kind: Kind,
	submissionId: number,
): Promise<void> {
	if (!i.inCachedGuild()) throw new UserError(GONE);
	if (!isStaff(i, ctx)) throw new UserError(STAFF_ONLY);
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const submission = getSubmission(ctx.db, i.guildId, submissionId);
	if (!submission || (i.message && submission.messageId !== i.message.id)) {
		throw new UserError(GONE);
	}
	if (submission.userId === i.user.id) throw new UserError(OWN);
	const status = kind === 'accept' ? 'accepted' : 'rejected';
	const reason = i.fields.getTextInputValue('reason').trim() || null;
	if (
		!decideSubmission(ctx.db, submission.id, {
			status,
			decidedBy: i.user.id,
			reason,
		})
	) {
		throw new UserError(HANDLED);
	}
	const app = getApplication(ctx.db, i.guildId, submission.applicationId);
	const appName = app?.name ?? 'Application';
	const notes: string[] = [];

	if (status === 'accepted' && app?.roleId) {
		await giveRole(i, ctx, submission, app.roleId, notes);
	}

	let user: Awaited<ReturnType<typeof ctx.client.users.fetch>> | null = null;
	try {
		user = await ctx.client.users.fetch(submission.userId);
		await user.send({
			content: decisionDm({
				status,
				appName,
				guildName: i.guild.name,
				reason,
			}),
			allowedMentions: { parse: [] },
		});
	} catch (err) {
		ctx.logger.warn({ err }, 'could not DM the applicant');
		notes.push("I couldn't DM the member.");
	}

	try {
		const message =
			i.message ??
			(submission.channelId && submission.messageId
				? await i.guild.channels
						.fetch(submission.channelId)
						.then((c) =>
							c?.isTextBased() && submission.messageId
								? c.messages.fetch(submission.messageId)
								: null,
						)
				: null);
		if (message) {
			const old = message.embeds[0];
			const embed = submissionEmbed({
				appName,
				userId: submission.userId,
				userTag: user?.tag ?? old?.author?.name ?? submission.userId,
				avatarUrl: user?.displayAvatarURL() ?? old?.author?.iconURL ?? '',
				answers: submission.answers,
				submissionId: submission.id,
				decision: { status, byId: i.user.id, reason },
			});
			await message.edit({
				embeds: [embed],
				components: [],
				allowedMentions: { parse: [] },
			});
		}
	} catch (err) {
		ctx.logger.warn({ err }, 'could not update the staff message');
	}

	const head =
		status === 'accepted' ? 'Application accepted.' : 'Application rejected.';
	await i.editReply({
		embeds: [successEmbed([head, ...notes].join('\n'))],
		allowedMentions: { parse: [] },
	});
}
