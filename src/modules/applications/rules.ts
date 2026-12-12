import {
	ActionRowBuilder,
	type APIEmbed,
	ButtonBuilder,
	ButtonStyle,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
} from 'discord.js';
import { apiCode } from '../../core/api-errors.js';
import { COLORS } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { Answer, Application } from './store.js';

export { MAX_APPLICATIONS, MAX_QUESTIONS } from './store.js';

// Embed budget (Discord caps one embed at 6000 characters in total):
// 5 questions x 45 + 5 answers x 1000 + decision field (~560) + title/author/
// description/footer (~150) stays under 6000; each field value stays <= 1024.
export const QUESTION_MAX = 45;
export const ANSWER_MAX = 1000;
export const REASON_MAX = 500;
export const NAME_MAX = 45;

const DEFAULT_PANEL_DESCRIPTION = 'Click the button below to apply.';

export function applicationModal(
	app: Pick<Application, 'id' | 'name' | 'questions'>,
): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(`application:submit:${app.id}`)
		.setTitle(app.name)
		.addComponents(
			app.questions.map((question, i) =>
				new ActionRowBuilder<TextInputBuilder>().addComponents(
					new TextInputBuilder()
						.setCustomId(`q${i}`)
						.setLabel(question)
						.setStyle(TextInputStyle.Paragraph)
						.setRequired(true)
						.setMaxLength(ANSWER_MAX),
				),
			),
		);
}

/** True when Discord says the channel or message no longer exists. */
export function isGoneError(err: unknown): boolean {
	const code = apiCode(err);
	return code === 10003 || code === 10008;
}

export function readAnswers(
	questions: string[],
	getField: (customId: string) => string,
): Answer[] {
	return questions.map((question, i) => {
		const answer = getField(`q${i}`).trim();
		if (!answer) throw new UserError('Please answer every question.');
		return { question, answer };
	});
}

export function reasonModal(
	kind: 'accept' | 'reject',
	submissionId: number,
): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(`application:${kind}-reason:${submissionId}`)
		.setTitle(kind === 'accept' ? 'Accept application' : 'Reject application')
		.addComponents(
			new ActionRowBuilder<TextInputBuilder>().addComponents(
				new TextInputBuilder()
					.setCustomId('reason')
					.setLabel('Reason (optional)')
					.setStyle(TextInputStyle.Paragraph)
					.setRequired(false)
					.setMaxLength(REASON_MAX),
			),
		);
}

export function submissionEmbed(input: {
	appName: string;
	userId: string;
	userTag: string;
	avatarUrl: string;
	answers: Answer[];
	submissionId: number;
	decision?: {
		status: 'accepted' | 'rejected';
		byId: string;
		reason: string | null;
	};
}): APIEmbed {
	const { decision } = input;
	const fields = input.answers.map((a) => ({
		name: a.question,
		value: a.answer,
	}));
	if (decision) {
		const verb = decision.status === 'accepted' ? 'Accepted' : 'Rejected';
		const reason = decision.reason ? `\nReason: ${decision.reason}` : '';
		fields.push({
			name: 'Decision',
			value: `${verb} by <@${decision.byId}>${reason}`,
		});
	}
	const color = !decision
		? COLORS.info
		: decision.status === 'accepted'
			? COLORS.success
			: COLORS.error;
	return {
		title: `Application: ${input.appName}`,
		color,
		author: { name: input.userTag, icon_url: input.avatarUrl },
		description: `<@${input.userId}> (${input.userId})`,
		fields,
		footer: { text: `Submission #${input.submissionId}` },
	};
}

export function reviewButtons(
	submissionId: number,
): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId(`application:accept:${submissionId}`)
			.setLabel('Accept')
			.setStyle(ButtonStyle.Success),
		new ButtonBuilder()
			.setCustomId(`application:reject:${submissionId}`)
			.setLabel('Reject')
			.setStyle(ButtonStyle.Danger),
	);
}

export function decisionDm(input: {
	status: 'accepted' | 'rejected';
	appName: string;
	guildName: string;
	reason: string | null;
}): string {
	const base = `Your application "${input.appName}" on ${input.guildName} was ${input.status}.`;
	return input.reason ? `${base}\nReason: ${input.reason}` : base;
}

export function applicationPanel(
	app: Pick<Application, 'id' | 'name'>,
	description: string | null,
): {
	embeds: APIEmbed[];
	components: ActionRowBuilder<ButtonBuilder>[];
} {
	return {
		embeds: [
			{
				title: app.name,
				description: description ?? DEFAULT_PANEL_DESCRIPTION,
				color: COLORS.info,
			},
		],
		components: [
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setCustomId(`application:apply:${app.id}`)
					.setLabel('Apply')
					.setStyle(ButtonStyle.Success),
			),
		],
	};
}
