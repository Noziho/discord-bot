import { describe, expect, it } from 'vitest';
import {
	actorProblem,
	C4_COLS,
	C4_ROWS,
	c4Drop,
	c4Empty,
	c4Result,
	challengeProblem,
	compareGuess,
	type Disc,
	hangmanResult,
	MAX_WRONG,
	type Mark,
	maskWord,
	parseGuess,
	type Rps,
	rpsResult,
	tttPlay,
	tttResult,
	wrongLetters,
} from '../../../src/modules/games/rules.js';
import { WORDS } from '../../../src/modules/games/words.js';

describe('tictactoe', () => {
	const lines = [
		[0, 1, 2],
		[3, 4, 5],
		[6, 7, 8],
		[0, 3, 6],
		[1, 4, 7],
		[2, 5, 8],
		[0, 4, 8],
		[2, 4, 6],
	];
	it.each(lines)('line %i-%i-%i wins', (a, b, c) => {
		for (const m of ['X', 'O'] as const) {
			const board: Mark[] = Array(9).fill(null);
			board[a] = board[b] = board[c] = m;
			expect(tttResult(board)).toBe(m);
		}
	});
	it('draw on a full board, null on an empty one', () => {
		const full: Mark[] = ['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X'];
		expect(tttResult(full)).toBe('draw');
		expect(tttResult(Array(9).fill(null))).toBeNull();
	});
	it('rejects taken and out-of-range cells without changing the board', () => {
		const board: Mark[] = Array(9).fill(null);
		expect(tttPlay(board, 4, 'X')).toBe(true);
		const snapshot = [...board];
		expect(tttPlay(board, 4, 'O')).toBe(false);
		expect(tttPlay(board, -1, 'O')).toBe(false);
		expect(tttPlay(board, 9, 'O')).toBe(false);
		expect(board).toEqual(snapshot);
	});
});

describe('connect4', () => {
	const place = (cells: [number, number][], d: 1 | 2 = 1) => {
		const b = c4Empty();
		for (const [r, c] of cells) b[r][c] = d;
		return b;
	};
	it('drops to the bottom and stacks', () => {
		const b = c4Empty();
		expect(b).toHaveLength(C4_ROWS);
		expect(b[0]).toHaveLength(C4_COLS);
		expect(c4Drop(b, 3, 1)).toBe(true);
		expect(c4Drop(b, 3, 2)).toBe(true);
		expect(b[5][3]).toBe(1);
		expect(b[4][3]).toBe(2);
	});
	it('rejects full and out-of-range columns', () => {
		const b = c4Empty();
		for (let i = 0; i < C4_ROWS; i++) expect(c4Drop(b, 0, 1)).toBe(true);
		expect(c4Drop(b, 0, 1)).toBe(false);
		expect(c4Drop(b, -1, 1)).toBe(false);
		expect(c4Drop(b, 7, 1)).toBe(false);
	});
	it('detects the four directions', () => {
		expect(
			c4Result(
				place([
					[5, 1],
					[5, 2],
					[5, 3],
					[5, 4],
				]),
			),
		).toBe(1);
		expect(
			c4Result(
				place(
					[
						[2, 6],
						[3, 6],
						[4, 6],
						[5, 6],
					],
					2,
				),
			),
		).toBe(2);
		expect(
			c4Result(
				place([
					[2, 0],
					[3, 1],
					[4, 2],
					[5, 3],
				]),
			),
		).toBe(1);
		expect(
			c4Result(
				place(
					[
						[2, 6],
						[3, 5],
						[4, 4],
						[5, 3],
					],
					2,
				),
			),
		).toBe(2);
	});
	it('three in a row does not win', () => {
		expect(
			c4Result(
				place([
					[5, 0],
					[5, 1],
					[5, 2],
				]),
			),
		).toBeNull();
	});
	it('full board without a winner is a draw', () => {
		// Column pattern 1,1,2,2,1,1 / 2,2,1,1,2,2 alternating by column pair
		// never makes four in any direction.
		const pat = [
			[1, 1, 2, 2, 1, 1, 2],
			[2, 2, 1, 1, 2, 2, 1],
			[1, 1, 2, 2, 1, 1, 2],
			[2, 2, 1, 1, 2, 2, 1],
			[1, 1, 2, 2, 1, 1, 2],
			[2, 2, 1, 1, 2, 2, 1],
		] as Disc[][];
		expect(c4Result(pat)).toBe('draw');
	});
	it('empty board is null', () => {
		expect(c4Result(c4Empty())).toBeNull();
	});
});

describe('rps', () => {
	const cases: [Rps, Rps, 'a' | 'b' | 'draw'][] = [
		['rock', 'rock', 'draw'],
		['paper', 'paper', 'draw'],
		['scissors', 'scissors', 'draw'],
		['rock', 'scissors', 'a'],
		['paper', 'rock', 'a'],
		['scissors', 'paper', 'a'],
		['scissors', 'rock', 'b'],
		['rock', 'paper', 'b'],
		['paper', 'scissors', 'b'],
	];
	it.each(cases)('%s vs %s -> %s', (a, b, r) => {
		expect(rpsResult(a, b)).toBe(r);
	});
});

describe('hangman', () => {
	it('masks the word', () => {
		expect(maskWord('apple', new Set(['p']))).toBe('_ p p _ _');
	});
	it('lists wrong letters sorted', () => {
		expect(wrongLetters('apple', new Set(['z', 'a', 'x', 'p']))).toEqual([
			'x',
			'z',
		]);
	});
	it('won when all letters are found, lost at 6 wrong', () => {
		expect(hangmanResult('apple', new Set(['a', 'p', 'l', 'e']))).toBe('won');
		expect(hangmanResult('apple', new Set(['a']))).toBeNull();
		const wrong = new Set('bcdfgh'.split(''));
		expect(wrong.size).toBe(MAX_WRONG);
		expect(hangmanResult('apple', wrong)).toBe('lost');
		expect(hangmanResult('apple', new Set('bcdfg'.split('')))).toBeNull();
	});
});

describe('guess', () => {
	it('parses whole numbers 1-100', () => {
		expect(parseGuess(' 42 ')).toBe(42);
		expect(parseGuess('1')).toBe(1);
		expect(parseGuess('100')).toBe(100);
	});
	it.each(['0', '101', '4.5', 'abc', '', '1e2'])('rejects %j', (raw) => {
		expect(parseGuess(raw)).toBeNull();
	});
	it('compares', () => {
		expect(compareGuess(50, 25)).toBe('higher');
		expect(compareGuess(50, 75)).toBe('lower');
		expect(compareGuess(50, 50)).toBe('correct');
	});
});

describe('checks', () => {
	it('challengeProblem', () => {
		expect(challengeProblem('a', { id: 'a', bot: false })).toBe(
			"You can't challenge yourself.",
		);
		expect(challengeProblem('a', { id: 'b', bot: true })).toBe(
			"You can't challenge a bot.",
		);
		expect(challengeProblem('a', { id: 'b', bot: false })).toBeNull();
	});
	it('actorProblem', () => {
		expect(actorProblem(['a', 'b'], 'c', 'a')).toBe('This game is not yours.');
		expect(actorProblem(['a', 'b'], 'b', 'a')).toBe("It's not your turn.");
		expect(actorProblem(['a', 'b'], 'a', 'a')).toBeNull();
		expect(actorProblem(['a', 'b'], 'b', null)).toBeNull();
	});
});

describe('WORDS', () => {
	it('has 100+ unique lowercase words of 4-10 letters', () => {
		expect(WORDS.length).toBeGreaterThanOrEqual(100);
		for (const w of WORDS) expect(w).toMatch(/^[a-z]{4,10}$/);
		expect(new Set(WORDS).size).toBe(WORDS.length);
	});
});
