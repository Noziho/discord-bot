export const INACTIVITY_MS = 120_000;

// Tic-tac-toe
export type Mark = 'X' | 'O' | null;

const TTT_LINES = [
	[0, 1, 2],
	[3, 4, 5],
	[6, 7, 8],
	[0, 3, 6],
	[1, 4, 7],
	[2, 5, 8],
	[0, 4, 8],
	[2, 4, 6],
] as const;

export function tttPlay(board: Mark[], cell: number, mark: 'X' | 'O'): boolean {
	if (!Number.isInteger(cell) || cell < 0 || cell > 8 || board[cell]) {
		return false;
	}
	board[cell] = mark;
	return true;
}

export function tttResult(board: Mark[]): 'X' | 'O' | 'draw' | null {
	for (const [a, b, c] of TTT_LINES) {
		const m = board[a];
		if (m && m === board[b] && m === board[c]) return m;
	}
	return board.every((m) => m !== null) ? 'draw' : null;
}

// Connect 4
export const C4_ROWS = 6;
export const C4_COLS = 7;
export type Disc = 0 | 1 | 2;

/** Row 0 is the top. */
export function c4Empty(): Disc[][] {
	return Array.from({ length: C4_ROWS }, () =>
		Array.from({ length: C4_COLS }, (): Disc => 0),
	);
}

export function c4Drop(board: Disc[][], col: number, disc: 1 | 2): boolean {
	if (!Number.isInteger(col) || col < 0 || col >= C4_COLS) return false;
	for (let r = C4_ROWS - 1; r >= 0; r--) {
		if (board[r][col] === 0) {
			board[r][col] = disc;
			return true;
		}
	}
	return false;
}

const C4_DIRS = [
	[0, 1],
	[1, 0],
	[1, 1],
	[1, -1],
] as const;

export function c4Result(board: Disc[][]): 1 | 2 | 'draw' | null {
	for (let r = 0; r < C4_ROWS; r++) {
		for (let c = 0; c < C4_COLS; c++) {
			const d = board[r][c];
			if (d === 0) continue;
			for (const [dr, dc] of C4_DIRS) {
				let n = 1;
				while (
					n < 4 &&
					board[r + dr * n]?.[c + dc * n] === d // out of bounds -> undefined
				) {
					n++;
				}
				if (n === 4) return d;
			}
		}
	}
	return board[0].every((d) => d !== 0) ? 'draw' : null;
}

// Rock paper scissors
export type Rps = 'rock' | 'paper' | 'scissors';

const BEATS: Record<Rps, Rps> = {
	rock: 'scissors',
	paper: 'rock',
	scissors: 'paper',
};

export function rpsResult(a: Rps, b: Rps): 'a' | 'b' | 'draw' {
	if (a === b) return 'draw';
	return BEATS[a] === b ? 'a' : 'b';
}

// Hangman
export const MAX_WRONG = 6;

export function maskWord(word: string, guessed: ReadonlySet<string>): string {
	return [...word].map((l) => (guessed.has(l) ? l : '_')).join(' ');
}

export function wrongLetters(
	word: string,
	guessed: ReadonlySet<string>,
): string[] {
	return [...guessed].filter((l) => !word.includes(l)).sort();
}

export function hangmanResult(
	word: string,
	guessed: ReadonlySet<string>,
): 'won' | 'lost' | null {
	if (wrongLetters(word, guessed).length >= MAX_WRONG) return 'lost';
	return [...word].every((l) => guessed.has(l)) ? 'won' : null;
}

// Guess the number
export const GUESS_MAX = 100;
export const GUESS_TRIES = 7;

export function parseGuess(raw: string): number | null {
	const s = raw.trim();
	if (!/^\d+$/.test(s)) return null;
	const n = Number(s);
	return n >= 1 && n <= GUESS_MAX ? n : null;
}

/** 'higher' means the secret number is greater than n. */
export function compareGuess(
	target: number,
	n: number,
): 'higher' | 'lower' | 'correct' {
	if (n === target) return 'correct';
	return target > n ? 'higher' : 'lower';
}

// Checks
export function challengeProblem(
	challengerId: string,
	opponent: { id: string; bot: boolean },
): string | null {
	if (opponent.id === challengerId) return "You can't challenge yourself.";
	if (opponent.bot) return "You can't challenge a bot.";
	return null;
}

/** turnPlayer is null when the game has no turns (RPS, pending challenge). */
export function actorProblem(
	players: readonly string[],
	userId: string,
	turnPlayer: string | null,
): string | null {
	if (!players.includes(userId)) return 'This game is not yours.';
	if (turnPlayer !== null && turnPlayer !== userId) {
		return "It's not your turn.";
	}
	return null;
}
