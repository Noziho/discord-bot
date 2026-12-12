import { OverwriteType, PermissionFlagsBits } from 'discord.js';
import { describe, expect, it } from 'vitest';
import type { Actor } from '../../../src/core/permissions.js';
import {
	createRenameLimiter,
	DEFAULT_TICKET_MESSAGE,
	isTicketStaff,
	panelView,
	parseId,
	renderTicketMessage,
	TICKET_PERMS,
	ticketChannelName,
	ticketOverwrites,
} from '../../../src/modules/tickets/rules.js';

const config = { modRoleIds: ['mod'], adminRoleIds: ['adm'] };
const actor = (over: Partial<Actor> = {}): Actor => ({
	roleIds: [],
	permissions: 0n,
	isOwner: false,
	...over,
});

describe('ticketChannelName', () => {
	it('pads to four digits and grows beyond', () => {
		expect(ticketChannelName(42)).toBe('ticket-0042');
		expect(ticketChannelName(12345)).toBe('ticket-12345');
	});
});

describe('isTicketStaff', () => {
	const category = { staffRoleIds: ['staff'] };

	it('accepts a category staff role', () => {
		expect(
			isTicketStaff(['staff'], category, actor({ roleIds: ['staff'] }), config),
		).toBe(true);
	});

	it('rejects a member with no role and no permission', () => {
		expect(isTicketStaff([], category, actor(), config)).toBe(false);
	});

	it('accepts a bot moderator role', () => {
		expect(
			isTicketStaff(['mod'], category, actor({ roleIds: ['mod'] }), config),
		).toBe(true);
	});

	it('accepts an Administrator', () => {
		expect(
			isTicketStaff(
				[],
				category,
				actor({ permissions: PermissionFlagsBits.Administrator }),
				config,
			),
		).toBe(true);
	});

	it('only counts the moderator level for a deleted category', () => {
		expect(
			isTicketStaff(['staff'], null, actor({ roleIds: ['staff'] }), config),
		).toBe(false);
		expect(
			isTicketStaff(['mod'], null, actor({ roleIds: ['mod'] }), config),
		).toBe(true);
	});
});

describe('renderTicketMessage', () => {
	it('uses the default message', () => {
		expect(renderTicketMessage(null, '1')).toBe(
			'Thanks <@1>! Describe your request and a staff member will answer soon.',
		);
		expect(DEFAULT_TICKET_MESSAGE).toContain('{user}');
	});

	it('replaces every placeholder', () => {
		expect(renderTicketMessage('{user}{user}', '7')).toBe('<@7><@7>');
	});

	it('caps at 4000 characters', () => {
		expect(renderTicketMessage('a'.repeat(5000), '1')).toHaveLength(4000);
	});
});

describe('panelView', () => {
	it('is empty without categories', () => {
		expect(panelView([])).toEqual({ kind: 'empty' });
	});

	it('is a button for one category', () => {
		expect(panelView([{ id: 3, name: 'Help' }])).toEqual({
			kind: 'button',
			categoryId: 3,
		});
	});

	it('is a menu for several categories, in order', () => {
		const view = panelView([
			{ id: 1, name: 'A' },
			{ id: 2, name: 'B' },
			{ id: 3, name: 'x'.repeat(150) },
		]);
		expect(view.kind).toBe('menu');
		if (view.kind !== 'menu') return;
		expect(view.options.map((o) => o.value)).toEqual(['1', '2', '3']);
		expect(view.options[0]?.label).toBe('A');
		expect(view.options[2]?.label).toHaveLength(100);
	});
});

describe('createRenameLimiter', () => {
	it('refund gives the last slot back', () => {
		const limiter = createRenameLimiter(2, 600_000, () => 0);
		limiter.tryConsume('c');
		limiter.tryConsume('c');
		limiter.refund('c');
		expect(limiter.tryConsume('c')).toEqual({ ok: true });
		expect(limiter.tryConsume('c').ok).toBe(false);
	});

	it('allows two renames per window then refuses', () => {
		let t = 0;
		const limiter = createRenameLimiter(2, 600_000, () => t);
		expect(limiter.tryConsume('c')).toEqual({ ok: true });
		t = 1000;
		expect(limiter.tryConsume('c')).toEqual({ ok: true });
		t = 2000;
		const res = limiter.tryConsume('c');
		expect(res.ok).toBe(false);
		if (!res.ok) expect(res.retryAfterMs).toBe(598_000);
		t = 600_000;
		expect(limiter.tryConsume('c')).toEqual({ ok: true });
	});

	it('tracks channels independently', () => {
		const limiter = createRenameLimiter(2, 600_000, () => 0);
		limiter.tryConsume('a');
		limiter.tryConsume('a');
		expect(limiter.tryConsume('a').ok).toBe(false);
		expect(limiter.tryConsume('b')).toEqual({ ok: true });
	});
});

describe('parseId', () => {
	it('accepts positive integers only', () => {
		expect(parseId('42')).toBe(42);
		for (const bad of [
			'0',
			'-1',
			'01',
			'1e3',
			'abc',
			'',
			'12345678901234567890',
		]) {
			expect(parseId(bad)).toBeNull();
		}
		expect(parseId(undefined)).toBeNull();
	});
});

describe('ticketOverwrites', () => {
	const out = ticketOverwrites({
		guildId: 'g',
		ownerId: 'o',
		botId: 'b',
		roleIds: ['r1', 'r1', 'g', 'r2'],
	});
	it('denies @everyone and allows owner, bot and deduped roles', () => {
		expect(out.map((x) => x.id)).toEqual(['g', 'o', 'r1', 'r2', 'b']);
		expect(out[0]).toMatchObject({
			type: OverwriteType.Role,
			deny: [PermissionFlagsBits.ViewChannel],
		});
		expect(out[1]).toMatchObject({ type: OverwriteType.Member });
		expect(out[2]).toMatchObject({ type: OverwriteType.Role });
		expect(out[1]?.allow).toEqual(TICKET_PERMS);
		expect(out[2]?.allow).toEqual(TICKET_PERMS);
	});
	it('gives the bot ManageChannels too', () => {
		expect(out[4]?.allow).toEqual([
			...TICKET_PERMS,
			PermissionFlagsBits.ManageChannels,
		]);
		expect(TICKET_PERMS).toHaveLength(5);
	});
});
