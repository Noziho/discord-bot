import {
	type ButtonInteraction,
	type Guild,
	MessageFlags,
	type ModalSubmitInteraction,
} from 'discord.js';
import { mapApiError } from '../../core/api-errors.js';
import { successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext } from '../../core/module.js';
import {
	applicationModal,
	isGoneError,
	readAnswers,
	reviewButtons,
	submissionEmbed,
} from './rules.js';
import {
	type Answer,
	attachMessage,
	cancelByMessage,
	deleteSubmission,
	findPending,
	getApplication,
	reserveSubmission,
	type Submission,
} from './store.js';

const GONE = 'This application no longer exists.';
const PENDING =
	'You already have a pending application. Wait for the staff to answer it.';
const CHANGED =
	'This application changed while you were filling it in. Please apply again.';
const CHANNEL_UNAVAILABLE =
	'The staff channel for this application is unavailable. Please tell an admin.';
const FAILED =
	'Something went wrong while sending your application. Please try again.';

/**
 * Checks the staff message of a pending submission still exists. If it is
 * gone (deleted channel/message), the pending row is cancelled so the member
 * is not blocked forever. Unknown errors keep the submission live.
 */
async function isStillLive(
	guild: Guild,
	pending: Submission,
	ctx: BotContext,
): Promise<boolean> {
	const { channelId, messageId } = pending;
	if (!channelId || !messageId) return true;
	try {
		const channel = await guild.channels.fetch(channelId);
		if (!channel?.isTextBased()) {
			cancelByMessage(ctx.db, messageId);
			return false;
		}
		await channel.messages.fetch(messageId);
		return true;
	} catch (err) {
		if (isGoneError(err)) {
			cancelByMessage(ctx.db, messageId);
			return false;
		}
		ctx.logger.warn({ err }, 'could not check the pending application');
		return true;
	}
}

export async function startApplication(
	i: ButtonInteraction,
	ctx: BotContext,
	applicationId: number,
): Promise<void> {
	if (!i.inCachedGuild()) throw new UserError(GONE);
	const guild = i.guild;
	const app = getApplication(ctx.db, guild.id, applicationId);
	if (!app) throw new UserError(GONE);
	if (app.questions.length === 0) {
		throw new UserError('This application is not ready yet.');
	}
	const pending = findPending(ctx.db, guild.id, i.user.id);
	if (pending && (await isStillLive(guild, pending, ctx))) {
		throw new UserError(PENDING);
	}
	if (app.roleId && i.member.roles.cache.has(app.roleId)) {
		throw new UserError('You already have the role for this application.');
	}
	// A modal must be the first response: no deferReply here.
	await i.showModal(applicationModal(app));
}

function readSubmitted(
	i: ModalSubmitInteraction,
	questions: string[],
): Answer[] {
	if (i.fields.fields.size !== questions.length) throw new UserError(CHANGED);
	return readAnswers(questions, (customId) => {
		try {
			return i.fields.getTextInputValue(customId);
		} catch {
			throw new UserError(CHANGED);
		}
	});
}

export async function submitApplication(
	i: ModalSubmitInteraction,
	ctx: BotContext,
	applicationId: number,
): Promise<void> {
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const guild = i.guild;
	const app = guild ? getApplication(ctx.db, guild.id, applicationId) : null;
	if (!guild || !app) throw new UserError(GONE);
	const answers = readSubmitted(i, app.questions);
	const reserved = reserveSubmission(ctx.db, {
		guildId: guild.id,
		applicationId: app.id,
		userId: i.user.id,
		answers,
	});
	if (!reserved.ok) throw new UserError(PENDING);
	const submission = reserved.submission;
	try {
		const channel = await guild.channels.fetch(app.channelId).catch(() => null);
		if (!channel?.isTextBased()) {
			deleteSubmission(ctx.db, submission.id);
			ctx.logger.warn(
				{ guildId: guild.id, applicationId: app.id, channelId: app.channelId },
				'staff channel missing or not text-based',
			);
			throw new UserError(CHANNEL_UNAVAILABLE);
		}
		let posted: Awaited<ReturnType<typeof channel.send>>;
		try {
			posted = await channel.send({
				embeds: [
					submissionEmbed({
						appName: app.name,
						userId: i.user.id,
						userTag: i.user.tag,
						avatarUrl: i.user.displayAvatarURL(),
						answers,
						submissionId: submission.id,
					}),
				],
				components: [reviewButtons(submission.id)],
				allowedMentions: { parse: [] },
			});
		} catch (err) {
			deleteSubmission(ctx.db, submission.id);
			ctx.logger.warn(
				{ err, guildId: guild.id, applicationId: app.id },
				'could not post application to staff channel',
			);
			throw new UserError(CHANNEL_UNAVAILABLE);
		}
		if (!attachMessage(ctx.db, submission.id, channel.id, posted.id)) {
			deleteSubmission(ctx.db, submission.id);
			await posted.delete().catch(() => undefined);
			throw new UserError(FAILED);
		}
	} catch (err) {
		// Never leave a pending row behind (deleting twice is harmless).
		deleteSubmission(ctx.db, submission.id);
		if (err instanceof UserError) throw err;
		return mapApiError(err);
	}
	await i.editReply({
		embeds: [
			successEmbed(
				'Your application has been sent. You will get a DM when the staff answers.',
			),
		],
		allowedMentions: { parse: [] },
	});
}
