import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	consumeBotAction,
	resetBotActions,
} from '../../../src/core/bot-actions.js';
import type { HierarchyInput } from '../../../src/core/permissions.js';
import { createDb, type Db } from '../../../src/db/index.js';
import {
	createCase,
	listActiveWarnings,
} from '../../../src/modules/moderation/cases.js';
import {
	caseEmbed,
	runSanction,
	type SanctionPlan,
	sanctionDmText,
} from '../../../src/modules/moderation/sanction.js';

const h: HierarchyInput = {
	actorId: 'm',
	actorTopPosition: 10,
	actorIsOwner: false,
	targetId: 't',
	targetTopPosition: 5,
	ownerId: 'o',
	botTopPosition: 20,
};

let db: Db;
let plan: SanctionPlan;
let fx: {
	sendDm: ReturnType<typeof vi.fn>;
	apply: ReturnType<typeof vi.fn>;
	logCase: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
	db = createDb(':memory:');
	resetBotActions();
	plan = {
		guildId: 'g1',
		type: 'warn',
		targetId: 't',
		moderatorId: 'm',
		reason: 'spam',
		hierarchy: h,
		dmOnSanction: true,
	};
	fx = {
		sendDm: vi.fn().mockResolvedValue(undefined),
		apply: vi.fn().mockResolvedValue(undefined),
		logCase: vi.fn().mockResolvedValue(undefined),
	};
});

describe('runSanction', () => {
	it('hierarchy failure: no DM, no apply, no case', async () => {
		await expect(
			runSanction(
				db,
				{ ...plan, hierarchy: { ...h, targetTopPosition: 99 } },
				fx,
			),
		).rejects.toThrow('This member has a role equal to or higher than yours.');
		expect(fx.sendDm).not.toHaveBeenCalled();
		expect(fx.apply).not.toHaveBeenCalled();
		expect(listActiveWarnings(db, 'g1', 't')).toEqual([]);
	});

	it('bot too low: dedicated message, nothing applied', async () => {
		await expect(
			runSanction(db, { ...plan, hierarchy: { ...h, botTopPosition: 5 } }, fx),
		).rejects.toThrow('My role is too low');
		expect(fx.apply).not.toHaveBeenCalled();
	});

	it('closed DMs: sanction and case still exist', async () => {
		fx.sendDm.mockRejectedValue(new Error('Cannot send messages to this user'));
		const c = await runSanction(db, { ...plan, type: 'ban' }, fx);
		expect(fx.apply).toHaveBeenCalled();
		expect(c.caseNumber).toBe(1);
	});

	it('DM is sent before apply', async () => {
		const order: string[] = [];
		fx.sendDm.mockImplementation(async () => {
			order.push('dm');
		});
		fx.apply.mockImplementation(async () => {
			order.push('apply');
		});
		await runSanction(db, { ...plan, type: 'kick' }, fx);
		expect(order).toEqual(['dm', 'apply']);
	});

	it('does not mark a bot action for kick (nothing consumes it)', async () => {
		await runSanction(db, { ...plan, type: 'kick' }, fx);
		expect(consumeBotAction('g1', 't', 'kick')).toBeNull();
	});

	it('no DM when dmOnSanction is false', async () => {
		await runSanction(db, { ...plan, dmOnSanction: false }, fx);
		expect(fx.sendDm).not.toHaveBeenCalled();
	});

	it('no DM for unban', async () => {
		await runSanction(db, { ...plan, type: 'unban', hierarchy: null }, fx);
		expect(fx.sendDm).not.toHaveBeenCalled();
	});

	it('apply failure: no case created', async () => {
		fx.apply.mockRejectedValue(new Error('Missing Permissions'));
		await expect(runSanction(db, plan, fx)).rejects.toThrow();
		expect(
			createCase(db, {
				guildId: 'g1',
				type: 'warn',
				targetId: 't',
				moderatorId: 'm',
			}).caseNumber,
		).toBe(1);
	});

	it('truncates a 2000-char reason to 512 for the audit log', async () => {
		await runSanction(db, { ...plan, reason: 'x'.repeat(2000) }, fx);
		expect(fx.apply.mock.calls[0]?.[0]).toHaveLength(512);
	});

	it('uses a default audit reason', async () => {
		await runSanction(db, { ...plan, reason: null }, fx);
		expect(fx.apply.mock.calls[0]?.[0]).toBe('No reason provided');
	});

	it('ban by ID without hierarchy', async () => {
		const c = await runSanction(
			db,
			{ ...plan, type: 'ban', hierarchy: null },
			fx,
		);
		expect(fx.apply).toHaveBeenCalled();
		expect(c.type).toBe('ban');
	});

	it('marks bot-made bans', async () => {
		const c = await runSanction(db, { ...plan, type: 'ban' }, fx);
		expect(consumeBotAction('g1', 't', 'ban')).toBe(c.caseNumber);
	});

	it('log channel failure cancels nothing', async () => {
		fx.logCase.mockRejectedValue(new Error('boom'));
		const c = await runSanction(db, plan, fx);
		expect(c.caseNumber).toBe(1);
		expect(listActiveWarnings(db, 'g1', 't')).toHaveLength(1);
	});
});

describe('runSanction without hierarchy', () => {
	const noH = (extra: Partial<SanctionPlan>): SanctionPlan => ({
		...plan,
		type: 'ban',
		hierarchy: null,
		ownerId: 'o',
		...extra,
	});
	it('refuses banning yourself by ID', async () => {
		await expect(runSanction(db, noH({ targetId: 'm' }), fx)).rejects.toThrow(
			"You can't sanction yourself.",
		);
		expect(fx.apply).not.toHaveBeenCalled();
	});
	it('refuses banning the owner by ID', async () => {
		await expect(runSanction(db, noH({ targetId: 'o' }), fx)).rejects.toThrow(
			"You can't sanction the server owner.",
		);
		expect(fx.apply).not.toHaveBeenCalled();
	});
	it('allows an unrelated absent target', async () => {
		await runSanction(db, noH({ targetId: 'x' }), fx);
		expect(fx.apply).toHaveBeenCalled();
	});
});

describe('sanctionDmText', () => {
	it('timeout includes duration and default reason', () => {
		const t = sanctionDmText('timeout', 'S', null, 600);
		expect(t).toContain('10m');
		expect(t).toContain('No reason provided');
	});
	it('ban mentions server and reason', () => {
		expect(sanctionDmText('ban', 'Srv', 'bad')).toBe(
			'You have been banned from **Srv**. Reason: bad',
		);
	});
});

describe('caseEmbed', () => {
	it('has title and fields', () => {
		const c = createCase(db, {
			guildId: 'g1',
			type: 'timeout',
			targetId: 't',
			moderatorId: 'm',
			reason: 'r'.repeat(2000),
			durationSeconds: 3600,
		});
		const e = caseEmbed(c).toJSON();
		expect(e.title).toBe('Case #1 — Timeout');
		const names = e.fields?.map((f) => f.name);
		expect(names).toEqual(['Member', 'Moderator', 'Reason', 'Duration']);
		expect(e.fields?.[2]?.value.length).toBeLessThanOrEqual(1024);
	});
});
