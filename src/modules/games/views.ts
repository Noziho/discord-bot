import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	StringSelectMenuBuilder,
} from 'discord.js';
import {
	C4_COLS,
	type Disc,
	GUESS_MAX,
	GUESS_TRIES,
	MAX_WRONG,
	type Mark,
	maskWord,
	type Rps,
	wrongLetters,
} from './rules.js';
import type { Session } from './session.js';

export type DuelState = {
	pending: boolean;
	turn: 0 | 1;
	board: Mark[] | Disc[][] | null;
	picks: [Rps | null, Rps | null];
};

type Row = ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>;
type View = {
	content: string;
	components: Row[];
	allowedMentions: { parse: [] } | { users: string[] };
};

export const INACTIVITY_TEXT = 'Game cancelled: no activity for 2 minutes.';

const NO_MENTIONS = { parse: [] } as { parse: [] };
const GAME_NAMES = {
	tictactoe: 'Tic-tac-toe',
	connect4: 'Connect 4',
	rps: 'Rock paper scissors',
} as const;
const RPS_LABEL: Record<Rps, string> = {
	rock: 'Rock 🪨',
	paper: 'Paper 📄',
	scissors: 'Scissors ✂️',
};
const C4_EMOJI = ['⚫', '🔴', '🟡'] as const;

const mention = (id: string) => `<@${id}>`;

function row(buttons: (ButtonBuilder | StringSelectMenuBuilder)[]): Row {
	return new ActionRowBuilder<
		ButtonBuilder | StringSelectMenuBuilder
	>().addComponents(buttons);
}

function finish(content: string, outcome?: string): View {
	return {
		content: outcome ? `${content}\n${outcome}` : content,
		components: [],
		allowedMentions: NO_MENTIONS,
	};
}

export function challengeView(s: Session<DuelState>): View {
	const [a, b] = s.players;
	return {
		content: `${mention(a)} challenges ${mention(b)} to ${GAME_NAMES[s.kind as keyof typeof GAME_NAMES]}!`,
		components: [
			row([
				new ButtonBuilder()
					.setCustomId(`game:${s.id}:accept`)
					.setLabel('Accept')
					.setStyle(ButtonStyle.Success),
				new ButtonBuilder()
					.setCustomId(`game:${s.id}:decline`)
					.setLabel('Decline')
					.setStyle(ButtonStyle.Danger),
			]),
		],
		allowedMentions: { users: [b] },
	};
}

export function tttView(s: Session<DuelState>, outcome?: string): View {
	const board = s.state.board as Mark[];
	const [a, b] = s.players;
	const head = `❌ ${mention(a)} vs ⭕ ${mention(b)}`;
	const emoji = (m: Mark) => (m === 'X' ? '❌' : m === 'O' ? '⭕' : '⬜');
	if (outcome) {
		const grid = [0, 3, 6]
			.map((r) =>
				board
					.slice(r, r + 3)
					.map(emoji)
					.join(''),
			)
			.join('\n');
		return finish(`${head}\n${grid}`, outcome);
	}
	const rows = [0, 3, 6].map((r) =>
		row(
			board.slice(r, r + 3).map((m, k) => {
				const btn = new ButtonBuilder()
					.setCustomId(`game:${s.id}:ttt:${r + k}`)
					.setStyle(m ? ButtonStyle.Secondary : ButtonStyle.Primary)
					.setDisabled(m !== null);
				return m ? btn.setEmoji(emoji(m)) : btn.setLabel('\u200b');
			}),
		),
	);
	return {
		content: `${head}\nIt's ${mention(s.players[s.state.turn])}'s turn.`,
		components: rows,
		allowedMentions: NO_MENTIONS,
	};
}

export function c4View(s: Session<DuelState>, outcome?: string): View {
	const board = s.state.board as Disc[][];
	const [a, b] = s.players;
	const head = `🔴 ${mention(a)} vs 🟡 ${mention(b)}`;
	const grid = board.map((r) => r.map((d) => C4_EMOJI[d]).join('')).join('\n');
	if (outcome) return finish(`${head}\n${grid}`, outcome);
	const buttons = Array.from({ length: C4_COLS }, (_, c) =>
		new ButtonBuilder()
			.setCustomId(`game:${s.id}:c4:${c}`)
			.setLabel(String(c + 1))
			.setStyle(ButtonStyle.Secondary)
			.setDisabled(board[0][c] !== 0),
	);
	return {
		content: `${head}\n${grid}\nIt's ${mention(s.players[s.state.turn])}'s turn.`,
		components: [row(buttons.slice(0, 4)), row(buttons.slice(4))],
		allowedMentions: NO_MENTIONS,
	};
}

export function rpsView(s: Session<DuelState>, outcome?: string): View {
	const [a, b] = s.players;
	const [pa, pb] = s.state.picks;
	const head = `RPS: ${mention(a)} vs ${mention(b)}`;
	if (outcome && pa && pb) {
		return finish(
			`${head}\n${mention(a)}: ${RPS_LABEL[pa]}\n${mention(b)}: ${RPS_LABEL[pb]}`,
			outcome,
		);
	}
	const status = (id: string, p: Rps | null) =>
		`${mention(id)}: ${p ? 'picked' : 'waiting'}`;
	const buttons = (['rock', 'paper', 'scissors'] as const).map((r) => {
		const [name, emoji] = RPS_LABEL[r].split(' ');
		return new ButtonBuilder()
			.setCustomId(`game:${s.id}:rps:${r}`)
			.setLabel(name)
			.setEmoji(emoji)
			.setStyle(ButtonStyle.Primary);
	});
	return {
		content: `${head}\n${status(a, pa)}\n${status(b, pb)}`,
		components: [row(buttons)],
		allowedMentions: NO_MENTIONS,
	};
}

export type HangmanState = { word: string; guessed: Set<string> };
export type GuessState = {
	target: number;
	tries: { n: number; hint: 'higher' | 'lower' }[];
};

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

export function hangmanView(s: Session<HangmanState>, outcome?: string): View {
	const { word, guessed } = s.state;
	const wrong = wrongLetters(word, guessed);
	const content = `Hangman: \`${maskWord(word, guessed)}\`\nWrong letters: ${wrong.join(', ') || 'none'}\nLives left: ${MAX_WRONG - wrong.length}`;
	if (outcome) return finish(content, outcome);
	const menu = (key: string, letters: string) => {
		const left = [...letters].filter((l) => !guessed.has(l));
		return left.length
			? row([
					new StringSelectMenuBuilder()
						.setCustomId(`game:${s.id}:letters:${key}`)
						.setPlaceholder(
							`Letters ${letters[0].toUpperCase()}–${letters.at(-1)?.toUpperCase()}`,
						)
						.addOptions(
							left.map((l) => ({ label: l.toUpperCase(), value: l })),
						),
				])
			: null;
	};
	return {
		content,
		components: [
			menu('am', ALPHABET.slice(0, 13)),
			menu('nz', ALPHABET.slice(13)),
		].filter((r): r is Row => r !== null),
		allowedMentions: NO_MENTIONS,
	};
}

export function guessView(s: Session<GuessState>, outcome?: string): View {
	const { tries } = s.state;
	const history = tries.map((t) => `${t.n} → ${t.hint}`).join('\n');
	const head = `Guess the number from 1 to ${GUESS_MAX}.\n${history ? `${history}\n` : ''}`;
	if (outcome) return finish(head.trimEnd(), outcome);
	const content = `${head}Tries left: ${GUESS_TRIES - tries.length}`;
	return {
		content,
		components: [
			row([
				new ButtonBuilder()
					.setCustomId(`game:${s.id}:guess`)
					.setLabel('Guess')
					.setStyle(ButtonStyle.Primary),
			]),
		],
		allowedMentions: NO_MENTIONS,
	};
}
