import { describe, expect, it } from 'vitest';
import { COLORS } from '../../../src/core/embeds.js';
import { UserError } from '../../../src/core/errors.js';
import {
	applicationModal,
	applicationPanel,
	decisionDm,
	readAnswers,
	reasonModal,
	reviewButtons,
	submissionEmbed,
} from '../../../src/modules/applications/rules.js';

type Row = {
	components: {
		custom_id: string;
		label?: string;
		required?: boolean;
		max_length?: number;
	}[];
};

function fields(modal: ReturnType<typeof applicationModal>) {
	return (modal.toJSON().components as unknown as Row[]).map(
		(r) => r.components[0],
	);
}

describe('applicationModal', () => {
	it('builds one required paragraph field per question', () => {
		const modal = applicationModal({
			id: 7,
			name: 'Moderator',
			questions: ['Age?', 'Why?', 'Experience?'],
		});
		const json = modal.toJSON();
		expect(json.custom_id).toBe('application:submit:7');
		expect(json.title).toBe('Moderator');
		const f = fields(modal);
		expect(f.map((x) => x?.custom_id)).toEqual(['q0', 'q1', 'q2']);
		expect(f.map((x) => x?.label)).toEqual(['Age?', 'Why?', 'Experience?']);
		for (const x of f) {
			expect(x?.required).toBe(true);
			expect(x?.max_length).toBe(1000);
		}
	});
});

describe('readAnswers', () => {
	it('returns trimmed pairs in order', () => {
		const values: Record<string, string> = { q0: '  a ', q1: 'b\n' };
		expect(readAnswers(['One', 'Two'], (id) => values[id] ?? '')).toEqual([
			{ question: 'One', answer: 'a' },
			{ question: 'Two', answer: 'b' },
		]);
	});

	it('rejects a blank answer', () => {
		expect(() => readAnswers(['One'], () => '   ')).toThrow(
			new UserError('Please answer every question.'),
		);
	});
});

describe('reasonModal', () => {
	it('builds an optional reason field', () => {
		const modal = reasonModal('reject', 3);
		const json = modal.toJSON();
		expect(json.custom_id).toBe('application:reject-reason:3');
		expect(json.title).toBe('Reject application');
		const [f] = fields(modal);
		expect(f?.custom_id).toBe('reason');
		expect(f?.label).toBe('Reason (optional)');
		expect(f?.required).toBeFalsy();
		expect(f?.max_length).toBe(500);
		expect(reasonModal('accept', 1).toJSON().title).toBe('Accept application');
	});
});

describe('submissionEmbed', () => {
	const base = {
		appName: 'Mod',
		userId: '5',
		userTag: 'bob',
		avatarUrl: 'https://example.com/a.png',
		answers: [
			{ question: 'Age?', answer: '20' },
			{ question: 'Why?', answer: 'Because' },
		],
		submissionId: 12,
	};

	it('renders a pending submission', () => {
		const e = submissionEmbed(base);
		expect(e.color).toBe(COLORS.info);
		expect(e.title).toBe('Application: Mod');
		expect(e.description).toBe('<@5> (5)');
		expect(e.author?.name).toBe('bob');
		expect(e.footer?.text).toBe('Submission #12');
		expect(e.fields).toEqual([
			{ name: 'Age?', value: '20' },
			{ name: 'Why?', value: 'Because' },
		]);
	});

	it('renders an accepted submission with a reason', () => {
		const e = submissionEmbed({
			...base,
			decision: { status: 'accepted', byId: '9', reason: 'Welcome' },
		});
		expect(e.color).toBe(COLORS.success);
		expect(e.fields?.at(-1)).toEqual({
			name: 'Decision',
			value: 'Accepted by <@9>\nReason: Welcome',
		});
	});

	it('renders a rejected submission without a reason', () => {
		const e = submissionEmbed({
			...base,
			decision: { status: 'rejected', byId: '9', reason: null },
		});
		expect(e.color).toBe(COLORS.error);
		expect(e.fields?.at(-1)).toEqual({
			name: 'Decision',
			value: 'Rejected by <@9>',
		});
	});
});

describe('reviewButtons', () => {
	it('has Accept and Reject', () => {
		const row = reviewButtons(4).toJSON();
		expect(
			row.components.map((c) => [
				(c as { custom_id: string }).custom_id,
				(c as { label: string }).label,
			]),
		).toEqual([
			['application:accept:4', 'Accept'],
			['application:reject:4', 'Reject'],
		]);
	});
});

describe('decisionDm', () => {
	const base = { appName: 'Mod', guildName: 'Srv' };
	it('formats accepted and rejected', () => {
		expect(decisionDm({ ...base, status: 'accepted', reason: null })).toBe(
			'Your application "Mod" on Srv was accepted.',
		);
		expect(decisionDm({ ...base, status: 'rejected', reason: 'No' })).toBe(
			'Your application "Mod" on Srv was rejected.\nReason: No',
		);
	});
});

describe('applicationPanel', () => {
	it('uses the default description and an Apply button', () => {
		const p = applicationPanel({ id: 4, name: 'Mod' }, null);
		expect(p.embeds[0]?.title).toBe('Mod');
		expect(p.embeds[0]?.description).toBe('Click the button below to apply.');
		expect(p.embeds[0]?.color).toBe(COLORS.info);
		const btn = p.components[0]?.toJSON().components[0] as {
			custom_id: string;
			label: string;
		};
		expect(btn.custom_id).toBe('application:apply:4');
		expect(btn.label).toBe('Apply');
		expect(
			applicationPanel({ id: 4, name: 'Mod' }, 'Join us').embeds[0]
				?.description,
		).toBe('Join us');
	});
});
