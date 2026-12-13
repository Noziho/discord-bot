import { MessageFlags } from 'discord.js';
import type { BotContext, ComponentHandler } from '../../core/module.js';
import {
	actorProblem,
	c4Drop,
	c4Result,
	type Disc,
	type Mark,
	type Rps,
	rpsResult,
	tttPlay,
	tttResult,
} from './rules.js';
import { endSession, getSession, type Session, touch } from './session.js';
import {
	c4View,
	type DuelState,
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
export async function expireDuel(
	ctx: BotContext,
	s: Session<DuelState>,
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

export const gameComponents: ComponentHandler = {
	prefix: 'game',
	async execute(i) {
		if (!i.isButton()) return;
		const [, id, action, arg] = i.customId.split(':');
		const s = getSession(id) as Session<DuelState> | undefined;
		const ephemeral = (content: string) =>
			i.reply({ content, flags: MessageFlags.Ephemeral });
		if (
			!s ||
			(s.kind !== 'tictactoe' && s.kind !== 'connect4' && s.kind !== 'rps')
		) {
			await ephemeral('This game is no longer available.');
			return;
		}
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
			if (action !== 'accept') return;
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
			if (!(pick in RPS_NAMES)) return;
			if (st.picks[idx]) return void (await ephemeral('You already picked.'));
			st.picks[idx] = pick;
			touch(s.id);
			const [pa, pb] = st.picks;
			if (!pa || !pb) {
				await i.update(rpsView(s));
				await i.followUp({
					content: `You picked ${RPS_NAMES[pick]}.`,
					flags: MessageFlags.Ephemeral,
				});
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
