import { describe, expect, it } from 'vitest';
import { c4Empty } from '../../../src/modules/games/rules.js';
import type { Session } from '../../../src/modules/games/session.js';
import {
	c4View,
	challengeView,
	type DuelState,
	type GuessState,
	guessView,
	type HangmanState,
	hangmanView,
	rpsView,
	tttView,
} from '../../../src/modules/games/views.js';

function session(
	kind: 'tictactoe' | 'connect4' | 'rps',
	state: Partial<DuelState> = {},
): Session<DuelState> {
	return {
		id: 'abcd1234',
		kind,
		players: ['111', '222'],
		channelId: 'c',
		messageId: null,
		state: {
			pending: false,
			turn: 0,
			board: null,
			picks: [null, null],
			...state,
		},
	};
}

// biome-ignore lint/suspicious/noExplicitAny: discord.js builder internals in tests
type Any = any;
const buttons = (v: { components: Any[] }) =>
	v.components.flatMap((r) => r.components.map((b: Any) => b.toJSON()));

describe('challengeView', () => {
	it('has accept and decline, mentioning only the opponent', () => {
		const v = challengeView(session('tictactoe', { pending: true }));
		expect(buttons(v).map((b) => b.custom_id)).toEqual([
			'game:abcd1234:accept',
			'game:abcd1234:decline',
		]);
		expect(v.allowedMentions).toEqual({ users: ['222'] });
		expect(v.content).toBe('<@111> challenges <@222> to Tic-tac-toe!');
	});
});

describe('tttView', () => {
	it('shows taken cells disabled and names the player to move', () => {
		const board = Array(9).fill(null);
		board[0] = 'X';
		board[4] = 'O';
		const v = tttView(session('tictactoe', { board, turn: 1 }));
		expect(v.components.map((r: Any) => r.components.length)).toEqual([
			3, 3, 3,
		]);
		const b = buttons(v);
		expect(b).toHaveLength(9);
		expect(b[0].emoji.name).toBe('❌');
		expect(b[0].disabled).toBe(true);
		expect(b[4].emoji.name).toBe('⭕');
		expect(b[1].disabled).toBeFalsy();
		expect(v.content).toContain('<@222>');
		expect(v.allowedMentions).toEqual({ parse: [] });
	});

	it('ends with the outcome and no buttons', () => {
		const v = tttView(
			session('tictactoe', { board: Array(9).fill(null) }),
			"It's a draw!",
		);
		expect(v.components).toEqual([]);
		expect(v.content.endsWith("It's a draw!")).toBe(true);
	});
});

describe('c4View', () => {
	it('renders 6x7 emoji, 4+3 buttons and disables full columns', () => {
		const board = c4Empty();
		for (let r = 0; r < 6; r++) board[r][2] = r % 2 ? 1 : 2;
		const v = c4View(session('connect4', { board }));
		const rows = v.content.split('\n').filter((l) => /^[⚫🔴🟡]+$/u.test(l));
		expect(rows).toHaveLength(6);
		for (const r of rows) expect([...r]).toHaveLength(7);
		expect(v.components.map((r: Any) => r.components.length)).toEqual([4, 3]);
		const b = buttons(v);
		expect(b[2].disabled).toBe(true);
		expect(b[0].disabled).toBeFalsy();
		expect(b[0].label).toBe('1');
	});

	it('ends with the outcome and no buttons', () => {
		const v = c4View(session('connect4', { board: c4Empty() }), '<@111> wins!');
		expect(v.components).toEqual([]);
		expect(v.content.endsWith('<@111> wins!')).toBe(true);
	});
});

describe('rpsView', () => {
	it('says who picked but not what', () => {
		const v = rpsView(session('rps', { picks: ['rock', null] }));
		expect(v.content).not.toMatch(/rock|🪨/i);
		expect(v.content).toContain('<@111>');
		expect(buttons(v)).toHaveLength(3);
	});

	it('reveals both picks with the outcome', () => {
		const v = rpsView(
			session('rps', { picks: ['rock', 'paper'] }),
			'<@222> wins!',
		);
		expect(v.components).toEqual([]);
		expect(v.content).toMatch(/Rock/);
		expect(v.content).toMatch(/Paper/);
		expect(v.content.endsWith('<@222> wins!')).toBe(true);
	});
});

describe('custom ids', () => {
	it('start with game:<id>: and fit in 100 chars', () => {
		const ids = [
			...buttons(challengeView(session('rps', { pending: true }))),
			...buttons(tttView(session('tictactoe', { board: Array(9).fill(null) }))),
			...buttons(c4View(session('connect4', { board: c4Empty() }))),
			...buttons(rpsView(session('rps'))),
		].map((b) => b.custom_id as string);
		for (const id of ids) {
			expect(id.startsWith('game:abcd1234:')).toBe(true);
			expect(id.length).toBeLessThanOrEqual(100);
		}
	});
});

function solo<S>(kind: 'hangman' | 'guess', state: S): Session<S> {
	return {
		id: 'abcd1234',
		kind,
		players: ['111'],
		channelId: 'c',
		messageId: null,
		state,
	};
}

const menus = (v: { components: Any[] }) =>
	v.components.map((r) => r.components[0].toJSON());

describe('hangmanView', () => {
	it('removes played letters from the menus', () => {
		const v = hangmanView(
			solo<HangmanState>('hangman', {
				word: 'banana',
				guessed: new Set(['a', 'n']),
			}),
		);
		const [am, nz] = menus(v);
		expect(am.custom_id).toBe('game:abcd1234:letters:am');
		expect(am.options).toHaveLength(12);
		expect(am.options.map((o: Any) => o.value)).not.toContain('a');
		expect(nz.custom_id).toBe('game:abcd1234:letters:nz');
		expect(nz.options).toHaveLength(12);
		expect(nz.options.map((o: Any) => o.value)).not.toContain('n');
		expect(am.options[0].label).toBe('B');
	});

	it('drops a menu with no letters left', () => {
		const guessed = new Set('abcdefghijklm');
		const v = hangmanView(
			solo<HangmanState>('hangman', { word: 'zzz', guessed }),
		);
		expect(v.components).toHaveLength(1);
	});

	it('shows the mask, wrong letters and lives', () => {
		const v = hangmanView(
			solo<HangmanState>('hangman', {
				word: 'cat',
				guessed: new Set(['c', 'x', 'z']),
			}),
		);
		expect(v.content).toContain('c _ _');
		expect(v.content).toContain('x, z');
		expect(v.content).toContain('Lives left: 4');
	});

	it('has no components with an outcome', () => {
		const v = hangmanView(
			solo<HangmanState>('hangman', { word: 'cat', guessed: new Set() }),
			'You lost!',
		);
		expect(v.components).toEqual([]);
		expect(v.content.endsWith('You lost!')).toBe(true);
	});
});

describe('guessView', () => {
	it('shows history, remaining tries and one guess button', () => {
		const v = guessView(
			solo<GuessState>('guess', {
				target: 60,
				tries: [{ n: 50, hint: 'higher' }],
			}),
		);
		expect(v.content).toContain('50 → higher');
		expect(v.content).toContain('Tries left: 6');
		const b = buttons(v);
		expect(b).toHaveLength(1);
		expect(b[0].custom_id).toBe('game:abcd1234:guess');
	});

	it('has no components with an outcome', () => {
		const v = guessView(
			solo<GuessState>('guess', { target: 60, tries: [] }),
			'Done',
		);
		expect(v.components).toEqual([]);
	});

	it('omits "Tries left" with an outcome', () => {
		const v = guessView(
			solo<GuessState>('guess', { target: 60, tries: [] }),
			'You found **60** in 1 try!',
		);
		expect(v.content).not.toContain('Tries left');
		expect(v.content.endsWith('You found **60** in 1 try!')).toBe(true);
	});
});
