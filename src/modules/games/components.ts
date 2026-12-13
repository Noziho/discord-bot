import {
	ActionRowBuilder,
	MessageFlags,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
} from 'discord.js';
import { UserError } from '../../core/errors.js';
import type { BotContext, ComponentHandler } from '../../core/module.js';
import {
	actorProblem,
	c4Drop,
	c4Result,
	compareGuess,
	type Disc,
	GUESS_MAX,
	GUESS_TRIES,
	hangmanResult,
	type Mark,
	parseGuess,
	type Rps,
	rpsResult,
	tttPlay,
	tttResult,
} from './rules.js';
import { endSession, getSession, type Session, touch } from './session.js';
import {
	c4View,
	type DuelState,
	type GuessState,
	guessView,
	type HangmanState,
	hangmanView,
	INACTIVITY_TEXT,
	rpsView,
	tttView,
} from './views.js';

const RPS_NAMES: Record<Rps, string> = {
	rock: 'Rock',
	paper: 'Paper',
	scissors: 'Scissors',
};

/** Edits the game message when the session times out; never throws. */
export async function expireGame(
	ctx: BotContext,
	s: Session<unknown>,
): Promise<void> {
	if (!s.messageId) return;
	try {
		const channel = await ctx.client.channels.fetch(s.channelId);
		if (!channel?.isTextBased()) return;
		await channel.messages.edit(s.messageId, {
			content: INACTIVITY_TEXT,
			components: [],
			allowedMentions: { parse: [] },
		});
	} catch (err) {
		ctx.logger.warn({ err, session: s.id }, 'Failed to expire game message');
	}
}

const mention = (id: string) => `<@${id}>`;

async function soloGame(
	i: Parameters<ComponentHandler['execute']>[0],
	s: Session,
	action: string,
	ephemeral: (content: string) => Promise<unknown>,
): Promise<void> {
	const problem = actorProblem(s.players, i.user.id, s.players[0]);
	if (problem) return void (await ephemeral(problem));
	if (s.kind === 'hangman') {
		if (!i.isStringSelectMenu()) return void (await ephemeral(GONE));
		const st = (s as Session<HangmanState>).state;
		const letter = i.values[0];
		if (!/^[a-z]$/.test(letter)) return void (await ephemeral(GONE));
		if (st.guessed.has(letter)) {
			return void (await ephemeral('You already tried that letter.'));
		}
		st.guessed.add(letter);
		const r = hangmanResult(st.word, st.guessed);
		if (!r) {
			touch(s.id);
			await i.update(hangmanView(s as Session<HangmanState>));
			return;
		}
		endSession(s.id);
		await i.update(
			hangmanView(
				s as Session<HangmanState>,
				`You ${r === 'won' ? 'won' : 'lost'}! The word was **${st.word}**.`,
			),
		);
		return;
	}
	if (i.isButton() && action === 'guess') {
		touch(s.id);
		await i.showModal(
			new ModalBuilder()
				.setCustomId(`game:${s.id}:guessmodal`)
				.setTitle('Guess the number')
				.addComponents(
					new ActionRowBuilder<TextInputBuilder>().addComponents(
						new TextInputBuilder()
							.setCustomId('value')
							.setLabel(`Your guess (1-${GUESS_MAX})`)
							.setStyle(TextInputStyle.Short)
							.setRequired(true)
							.setMaxLength(3),
					),
				),
		);
		return;
	}
	if (!i.isModalSubmit() || action !== 'guessmodal' || !i.isFromMessage()) {
		return void (await ephemeral(GONE));
	}
	const n = parseGuess(i.fields.getTextInputValue('value'));
	if (n === null) {
		throw new UserError(`Enter a whole number from 1 to ${GUESS_MAX}.`);
	}
	const gs = s as Session<GuessState>;
	const hint = compareGuess(gs.state.target, n);
	if (hint !== 'correct') gs.state.tries.push({ n, hint });
	const used = gs.state.tries.length + (hint === 'correct' ? 1 : 0);
	touch(s.id);
	if (hint === 'correct') {
		endSession(s.id);
		await i.update(
			guessView(
				gs,
				`You found **${n}** in ${used} ${used === 1 ? 'try' : 'tries'}!`,
			),
		);
	} else if (used >= GUESS_TRIES) {
		endSession(s.id);
		await i.update(
			guessView(gs, `Out of tries! The number was **${gs.state.target}**.`),
		);
	} else {
		await i.update(guessView(gs));
	}
}

const GONE = 'This game is no longer available.';

export const gameComponents: ComponentHandler = {
	prefix: 'game',
	async execute(i) {
		const [, id, action, arg] = i.customId.split(':');
		const found = getSession(id);
		const ephemeral = (content: string) =>
			i.reply({
				content,
				flags: MessageFlags.Ephemeral,
				allowedMentions: { parse: [] },
			});
		if (!found) return void (await ephemeral(GONE));
		if (found.kind === 'hangman' || found.kind === 'guess') {
			await soloGame(i, found, action, ephemeral);
			return;
		}
		if (!i.isButton()) return void (await ephemeral(GONE));
		const s = found as Session<DuelState>;
		const st = s.state;
		const [challenger, opponent] = s.players;

		if (st.pending) {
			if (i.user.id !== opponent) {
				await ephemeral(`Only ${mention(opponent)} can answer this challenge.`);
				return;
			}
			if (action === 'decline') {
				endSession(s.id);
				await i.update({
					content: `${mention(opponent)} declined the challenge.`,
					components: [],
					allowedMentions: { parse: [] },
				});
				return;
			}
			if (action !== 'accept') return void (await ephemeral(GONE));
			st.pending = false;
			touch(s.id);
			await i.update(
				s.kind === 'tictactoe'
					? tttView(s)
					: s.kind === 'connect4'
						? c4View(s)
						: rpsView(s),
			);
			return;
		}

		if (s.kind === 'rps') {
			const problem = actorProblem(s.players, i.user.id, null);
			if (problem) return void (await ephemeral(problem));
			const idx = i.user.id === challenger ? 0 : 1;
			const pick = arg as Rps;
			if (!(pick in RPS_NAMES)) return void (await ephemeral(GONE));
			if (st.picks[idx]) return void (await ephemeral('You already picked.'));
			st.picks[idx] = pick;
			touch(s.id);
			const [pa, pb] = st.picks;
			const picked = () =>
				i.followUp({
					content: `You picked ${RPS_NAMES[pick]}.`,
					flags: MessageFlags.Ephemeral,
					allowedMentions: { parse: [] },
				});
			if (!pa || !pb) {
				await i.update(rpsView(s));
				await picked();
				return;
			}
			const r = rpsResult(pa, pb);
			endSession(s.id);
			await i.update(
				rpsView(
					s,
					r === 'draw'
						? "It's a draw!"
						: `${mention(s.players[r === 'a' ? 0 : 1])} wins!`,
				),
			);
			await picked();
			return;
		}

		const problem = actorProblem(s.players, i.user.id, s.players[st.turn]);
		if (problem) return void (await ephemeral(problem));
		const n = Number(arg);
		let result: 'draw' | 0 | 1 | null = null;
		if (s.kind === 'tictactoe') {
			const mark = st.turn === 0 ? 'X' : 'O';
			if (!tttPlay(st.board as Mark[], n, mark)) {
				return void (await ephemeral('That cell is already taken.'));
			}
			const r = tttResult(st.board as Mark[]);
			result = r === 'draw' ? 'draw' : r === null ? null : r === 'X' ? 0 : 1;
		} else {
			const disc = st.turn === 0 ? 1 : 2;
			if (!c4Drop(st.board as Disc[][], n, disc)) {
				return void (await ephemeral('That column is full.'));
			}
			const r = c4Result(st.board as Disc[][]);
			result = r === 'draw' ? 'draw' : r === null ? null : r === 1 ? 0 : 1;
		}
		const view = s.kind === 'tictactoe' ? tttView : c4View;
		if (result === null) {
			st.turn = st.turn === 0 ? 1 : 0;
			touch(s.id);
			await i.update(view(s));
			return;
		}
		endSession(s.id);
		await i.update(
			view(
				s,
				result === 'draw'
					? "It's a draw!"
					: `${mention(s.players[result])} wins!`,
			),
		);
	},
};
