import { describe, expect, it } from 'vitest';
import {
	entryProblem,
	giveawayMessage,
	parseGiveawayDuration,
	pickWinners,
	rerollAnnouncement,
	winnersAnnouncement,
} from '../../../src/modules/giveaways/rules.js';
import type { Giveaway } from '../../../src/modules/giveaways/store.js';

const base: Giveaway = {
	id: 7,
	guildId: 'g',
	channelId: 'c',
	messageId: 'm',
	hostId: 'h',
	prize: 'Nitro',
	winnerCount: 2,
	endsAt: new Date(1_700_000_000_000),
	requiredRoleId: null,
	requiredLevel: null,
	status: 'open',
	taskId: 1,
	winnerIds: [],
};

function seq(): () => number {
	let s = 0.123;
	return () => {
		s = (s * 9301 + 0.49297) % 1;
		return s;
	};
}

describe('parseGiveawayDuration', () => {
	it('parses valid input', () => {
		expect(parseGiveawayDuration('2h')).toBe(7200);
	});
	it('rejects out of bounds', () => {
		const msg = 'A giveaway lasts between 1 minute and 60 days.';
		expect(() => parseGiveawayDuration('30s')).toThrow(msg);
		expect(() => parseGiveawayDuration('61d')).toThrow(msg);
	});
	it('rejects unreadable input', () => {
		expect(() => parseGiveawayDuration('abc')).toThrow(
			'Use a duration like 30m, 2h or 1d12h.',
		);
	});
});

describe('entryProblem', () => {
	const g = { requiredRoleId: 'r1', requiredLevel: 5 };
	it('reports missing role first', () => {
		expect(entryProblem({ roleIds: [], level: 1 }, g)).toBe(
			'You need the <@&r1> role to enter.',
		);
	});
	it('reports low level', () => {
		expect(entryProblem({ roleIds: ['r1'], level: 4 }, g)).toBe(
			'You need to be level 5 to enter.',
		);
	});
	it('passes', () => {
		expect(entryProblem({ roleIds: ['r1'], level: 5 }, g)).toBeNull();
		expect(
			entryProblem(
				{ roleIds: [], level: 0 },
				{ requiredRoleId: null, requiredLevel: null },
			),
		).toBeNull();
	});
});

describe('pickWinners', () => {
	const ten = Array.from({ length: 10 }, (_, i) => `u${i}`);
	it('picks distinct members of the list', () => {
		const w = pickWinners(ten, 3, seq());
		expect(new Set(w).size).toBe(3);
		for (const x of w) expect(ten).toContain(x);
	});
	it('returns everyone when count exceeds size', () => {
		expect([...pickWinners(['a', 'b'], 5, seq())].sort()).toEqual(['a', 'b']);
	});
	it('dedupes candidates', () => {
		expect([...pickWinners(['a', 'a', 'b'], 2, seq())].sort()).toEqual([
			'a',
			'b',
		]);
	});
	it('handles empty list', () => {
		expect(pickWinners([], 3, seq())).toEqual([]);
	});
	it('is deterministic for the same random', () => {
		expect(pickWinners(ten, 4, seq())).toEqual(pickWinners(ten, 4, seq()));
	});
});

describe('giveawayMessage', () => {
	it('renders an open giveaway', () => {
		const { embeds, components } = giveawayMessage(base, 3);
		const e = embeds[0]?.toJSON();
		expect(e?.title).toBe('Nitro');
		expect(e?.color).toBe(0x5865f2);
		expect(e?.description).toContain('Click the button below to enter!');
		expect(e?.description).toContain(
			'Ends <t:1700000000:R> (<t:1700000000:f>)',
		);
		expect(e?.description).toContain('Winners: 2');
		expect(e?.description).toContain('Hosted by <@h>');
		expect(e?.description).not.toContain('Required');
		expect(e?.fields?.[0]).toMatchObject({ name: 'Entries', value: '3' });
		expect(e?.footer?.text).toBe('Giveaway #7');
		const btn = components[0]?.toJSON().components[0] as {
			custom_id: string;
			disabled?: boolean;
		};
		expect(btn.custom_id).toBe('giveaway:enter:7');
		expect(btn.disabled).toBeFalsy();
	});
	it('shows conditions when defined', () => {
		const { embeds } = giveawayMessage(
			{ ...base, requiredRoleId: 'r1', requiredLevel: 5 },
			0,
		);
		const d = embeds[0]?.toJSON().description;
		expect(d).toContain('Required role: <@&r1>');
		expect(d).toContain('Required level: 5');
	});
	it('renders an ended giveaway', () => {
		const { embeds, components } = giveawayMessage(
			{ ...base, status: 'ended', winnerIds: ['a', 'b'] },
			3,
		);
		const e = embeds[0]?.toJSON();
		expect(e?.color).toBe(0x57f287);
		expect(e?.description).toContain('Ended <t:1700000000:R>');
		expect(e?.description).toContain('Winners: <@a>, <@b>');
		const btn = components[0]?.toJSON().components[0] as { disabled?: boolean };
		expect(btn.disabled).toBe(true);
		const none = giveawayMessage({ ...base, status: 'ended' }, 0);
		expect(none.embeds[0]?.toJSON().description).toContain('Winners: none');
	});
	it('renders a cancelled giveaway', () => {
		const { embeds, components } = giveawayMessage(
			{ ...base, status: 'cancelled' },
			1,
		);
		expect(embeds[0]?.toJSON().color).toBe(0xed4245);
		expect(embeds[0]?.toJSON().description).toBe(
			'This giveaway was cancelled.',
		);
		expect(components).toEqual([]);
	});
});

describe('announcements', () => {
	it('winners', () => {
		expect(winnersAnnouncement('Nitro', ['a'])).toBe(
			'Congratulations <@a>! You won **Nitro**.',
		);
		expect(winnersAnnouncement('Nitro', ['a', 'b'])).toBe(
			'Congratulations <@a>, <@b>! You won **Nitro**.',
		);
		expect(winnersAnnouncement('Nitro', [])).toBe(
			'No valid entries, so nobody won **Nitro**.',
		);
	});
	it('reroll', () => {
		expect(rerollAnnouncement('Nitro', ['a'])).toBe(
			'New winner: <@a>! You won **Nitro**.',
		);
		expect(rerollAnnouncement('Nitro', ['a', 'b'])).toBe(
			'New winners: <@a>, <@b>! You won **Nitro**.',
		);
		expect(rerollAnnouncement('Nitro', [])).toBe(
			'No other valid entries to reroll.',
		);
	});
});
