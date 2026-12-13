import { randomInt } from 'node:crypto';
import {
	type ChatInputCommandInteraction,
	InteractionContextType,
	SlashCommandBuilder,
} from 'discord.js';
import { UserError } from '../../core/errors.js';
import type { BotContext, SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { expireGame } from './components.js';
import { c4Empty, challengeProblem, GUESS_MAX } from './rules.js';
import { createSession, endSession, type GameKind } from './session.js';
import {
	challengeView,
	type DuelState,
	type GuessState,
	guessView,
	type HangmanState,
	hangmanView,
} from './views.js';
import { WORDS } from './words.js';

async function challenge(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	kind: 'tictactoe' | 'connect4' | 'rps',
): Promise<void> {
	const opponent = i.options.getUser('opponent', true);
	const problem = challengeProblem(i.user.id, opponent);
	if (problem) throw new UserError(problem);
	const state: DuelState = {
		pending: true,
		turn: 0,
		board:
			kind === 'tictactoe'
				? Array(9).fill(null)
				: kind === 'connect4'
					? c4Empty()
					: null,
		picks: [null, null],
	};
	const s = createSession<DuelState>(
		{
			kind: kind as GameKind,
			players: [i.user.id, opponent.id],
			state,
			channelId: i.channelId,
		},
		(sess) => expireGame(ctx, sess),
	);
	if ('busy' in s) {
		throw new UserError(
			s.busy === i.user.id
				? 'You are already in a game.'
				: `<@${s.busy}> is already in a game.`,
		);
	}
	try {
		const res = await i.reply({ ...challengeView(s), withResponse: true });
		s.messageId = res.resource?.message?.id ?? null;
	} catch (err) {
		endSession(s.id);
		throw err;
	}
}

async function solo(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	kind: 'hangman' | 'guess',
): Promise<void> {
	const s = createSession<HangmanState | GuessState>(
		{
			kind,
			players: [i.user.id],
			state:
				kind === 'hangman'
					? { word: WORDS[randomInt(WORDS.length)], guessed: new Set() }
					: { target: randomInt(1, GUESS_MAX + 1), tries: [] },
			channelId: i.channelId,
		},
		(sess) => expireGame(ctx, sess),
	);
	if ('busy' in s) throw new UserError('You are already in a game.');
	try {
		const view =
			kind === 'hangman' ? hangmanView(s as never) : guessView(s as never);
		const res = await i.reply({ ...view, withResponse: true });
		s.messageId = res.resource?.message?.id ?? null;
	} catch (err) {
		endSession(s.id);
		throw err;
	}
}

const opponentOption = (o: import('discord.js').SlashCommandUserOption) =>
	o.setName('opponent').setDescription('Who to challenge').setRequired(true);

export const gameCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('game')
		.setDescription('Play mini-games')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s
				.setName('tictactoe')
				.setDescription('Challenge someone to tic-tac-toe')
				.addUserOption(opponentOption),
		)
		.addSubcommand((s) =>
			s
				.setName('connect4')
				.setDescription('Challenge someone to Connect 4')
				.addUserOption(opponentOption),
		)
		.addSubcommand((s) =>
			s
				.setName('rps')
				.setDescription('Challenge someone to rock paper scissors')
				.addUserOption(opponentOption),
		)
		.addSubcommand((s) => s.setName('hangman').setDescription('Play hangman'))
		.addSubcommand((s) =>
			s.setName('guess').setDescription('Guess the number'),
		),
	access: COMMAND_ACCESS.game as { level: 'everyone' },
	async execute(i, ctx) {
		const sub = i.options.getSubcommand();
		if (sub === 'tictactoe' || sub === 'connect4' || sub === 'rps') {
			await challenge(i, ctx, sub);
			return;
		}
		await solo(i, ctx, sub as 'hangman' | 'guess');
	},
};
