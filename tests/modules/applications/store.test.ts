import { beforeEach, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../../../src/db/index.js';
import {
	addApplication,
	addQuestion,
	attachMessage,
	cancelByChannel,
	cancelByMessage,
	decideSubmission,
	deleteSubmission,
	findApplication,
	findPending,
	forgetRole,
	getApplication,
	getSubmission,
	listApplications,
	removeApplication,
	removeQuestion,
	reserveSubmission,
	updateApplication,
} from '../../../src/modules/applications/store.js';

let db: Db;
beforeEach(() => {
	db = createDb(':memory:');
});

function app(guildId: string, name: string, roleId: string | null = null) {
	return addApplication(db, { guildId, name, channelId: 'chan', roleId });
}

function reserve(
	guildId: string,
	applicationId: number,
	userId: string,
	now?: Date,
) {
	return reserveSubmission(
		db,
		{
			guildId,
			applicationId,
			userId,
			answers: [{ question: 'Why?', answer: 'Because' }],
		},
		now,
	);
}

function must(r: ReturnType<typeof reserve>) {
	if (!r.ok) throw new Error('expected ok');
	return r.submission;
}

describe('reserveSubmission', () => {
	it('blocks a second pending submission of the same member', () => {
		const a = app('g', 'Staff');
		const first = must(reserve('g', a.id, 'u'));
		const second = reserve('g', a.id, 'u');
		expect(second.ok).toBe(false);
		if (!second.ok) expect(second.existing.id).toBe(first.id);
	});

	it('blocks across applications of the same server only', () => {
		const a = app('g', 'Staff');
		const b = app('g', 'Helper');
		const other = app('h', 'Staff');
		must(reserve('g', a.id, 'u'));
		expect(reserve('g', b.id, 'u').ok).toBe(false);
		expect(reserve('g', a.id, 'v').ok).toBe(true);
		expect(reserve('h', other.id, 'u').ok).toBe(true);
	});

	it('purges an orphan older than 60 s but not a younger one', () => {
		const a = app('g', 'Staff');
		const t0 = new Date('2026-01-01T00:00:00Z');
		const first = must(reserve('g', a.id, 'u', t0));
		const at = (s: number) => new Date(t0.getTime() + s * 1000);
		// createdAt has second precision; 59 s later it still blocks.
		expect(reserve('g', a.id, 'u', at(59)).ok).toBe(false);
		expect(reserve('g', a.id, 'u', at(61)).ok).toBe(true);
		expect(attachMessage(db, first.id, 'c', 'm')).toBe(false);
	});

	it('does not purge a submission that has a message', () => {
		const a = app('g', 'Staff');
		const t0 = new Date('2026-01-01T00:00:00Z');
		const first = must(reserve('g', a.id, 'u', t0));
		attachMessage(db, first.id, 'c', 'm');
		const later = new Date(t0.getTime() + 3600_000);
		expect(reserve('g', a.id, 'u', later).ok).toBe(false);
	});

	it('frees the member after a decision, which applies only once', () => {
		const a = app('g', 'Staff');
		const s = must(reserve('g', a.id, 'u'));
		const accept = {
			status: 'accepted' as const,
			decidedBy: 'mod',
			reason: null,
		};
		expect(decideSubmission(db, s.id, accept)).toBe(true);
		expect(
			decideSubmission(db, s.id, {
				status: 'rejected',
				decidedBy: 'mod2',
				reason: 'no',
			}),
		).toBe(false);
		const got = getSubmission(db, 'g', s.id);
		expect(got?.status).toBe('accepted');
		expect(got?.decidedBy).toBe('mod');
		expect(got?.decidedAt).toBeInstanceOf(Date);
		expect(reserve('g', a.id, 'u').ok).toBe(true);
	});
});

describe('cancellation', () => {
	it('cancelByMessage cancels once and frees the member', () => {
		const a = app('g', 'Staff');
		const s = must(reserve('g', a.id, 'u'));
		attachMessage(db, s.id, 'c', 'm');
		expect(cancelByMessage(db, 'm')).toBe(true);
		expect(cancelByMessage(db, 'm')).toBe(false);
		expect(findPending(db, 'g', 'u')).toBeNull();
		expect(reserve('g', a.id, 'u').ok).toBe(true);
	});

	it('cancelByChannel only cancels pending ones of that channel', () => {
		const a = app('g', 'Staff');
		const s1 = must(reserve('g', a.id, 'u1'));
		const s2 = must(reserve('g', a.id, 'u2'));
		const s3 = must(reserve('g', a.id, 'u3'));
		const s4 = must(reserve('g', a.id, 'u4'));
		attachMessage(db, s1.id, 'c1', 'm1');
		attachMessage(db, s2.id, 'c1', 'm2');
		attachMessage(db, s3.id, 'c1', 'm3');
		attachMessage(db, s4.id, 'c2', 'm4');
		decideSubmission(db, s3.id, {
			status: 'accepted',
			decidedBy: 'mod',
			reason: null,
		});
		expect(cancelByChannel(db, 'c1')).toBe(2);
		expect(getSubmission(db, 'g', s1.id)?.status).toBe('cancelled');
		expect(getSubmission(db, 'g', s3.id)?.status).toBe('accepted');
		expect(getSubmission(db, 'g', s4.id)?.status).toBe('pending');
	});
});

describe('findPending / deleteSubmission', () => {
	it('finds the pending one and forgets a deleted one', () => {
		const a = app('g', 'Staff');
		const s = must(reserve('g', a.id, 'u'));
		expect(findPending(db, 'g', 'u')?.id).toBe(s.id);
		expect(findPending(db, 'h', 'u')).toBeNull();
		deleteSubmission(db, s.id);
		expect(findPending(db, 'g', 'u')).toBeNull();
		expect(getSubmission(db, 'g', s.id)).toBeNull();
	});

	it('ignores expired orphans but keeps fresh ones and attached ones', () => {
		const a = app('g', 'Staff');
		const t0 = new Date('2026-01-01T00:00:00Z');
		must(reserve('g', a.id, 'u', t0));
		expect(
			findPending(db, 'g', 'u', new Date(t0.getTime() + 59_000)),
		).not.toBeNull();
		expect(
			findPending(db, 'g', 'u', new Date(t0.getTime() + 61_000)),
		).toBeNull();
		const s2 = must(reserve('g', a.id, 'v', t0));
		attachMessage(db, s2.id, 'c', 'm');
		expect(
			findPending(db, 'g', 'v', new Date(t0.getTime() + 3_600_000))?.id,
		).toBe(s2.id);
	});

	it('parses the stored answers', () => {
		const a = app('g', 'Staff');
		const s = must(reserve('g', a.id, 'u'));
		expect(s.answers).toEqual([{ question: 'Why?', answer: 'Because' }]);
	});
});

describe('applications', () => {
	it('stores a trimmed name and finds it case-insensitively', () => {
		const a = app('g', '  Staff ');
		expect(a.name).toBe('Staff');
		expect(a.questions).toEqual([]);
		expect(findApplication(db, 'g', ' sTAFF ')?.id).toBe(a.id);
		expect(findApplication(db, 'h', 'staff')).toBeNull();
		expect(getApplication(db, 'g', a.id)?.name).toBe('Staff');
		expect(getApplication(db, 'h', a.id)).toBeNull();
	});

	it('rejects duplicate, empty and 26th names', () => {
		app('g', 'Staff');
		expect(() => app('g', ' staff ')).toThrow(
			'An application with that name already exists.',
		);
		expect(() => app('g', '   ')).toThrow(
			'The application name cannot be empty.',
		);
		for (let i = 1; i < 25; i++) app('g', `App ${i}`);
		expect(() => app('g', 'One more')).toThrow(
			'You can have at most 25 applications.',
		);
		expect(listApplications(db, 'g')).toHaveLength(25);
		expect(app('h', 'Staff').id).toBeGreaterThan(0);
	});

	it('lists sorted by id', () => {
		const a = app('g', 'B');
		const b = app('g', 'A');
		expect(listApplications(db, 'g').map((x) => x.id)).toEqual([a.id, b.id]);
	});

	it('updates with the same name checks', () => {
		const a = app('g', 'Staff');
		const b = app('g', 'Helper');
		expect(
			updateApplication(db, 'g', a.id, { name: ' Mod ', roleId: 'r' }),
		).toMatchObject({ name: 'Mod', roleId: 'r', channelId: 'chan' });
		expect(
			updateApplication(db, 'g', a.id, { roleId: null }).roleId,
		).toBeNull();
		expect(() => updateApplication(db, 'g', a.id, { name: 'helper' })).toThrow(
			'An application with that name already exists.',
		);
		expect(() => updateApplication(db, 'g', a.id, { name: ' ' })).toThrow(
			'The application name cannot be empty.',
		);
		expect(updateApplication(db, 'g', b.id, { name: 'HELPER' }).name).toBe(
			'HELPER',
		);
		expect(() => updateApplication(db, 'g', 999, { name: 'x' })).toThrow(
			'That application does not exist.',
		);
	});

	it('removes an application with its submissions', () => {
		const a = app('g', 'Staff');
		const s = must(reserve('g', a.id, 'u'));
		expect(removeApplication(db, 'g', a.id)).toBe(true);
		expect(removeApplication(db, 'g', a.id)).toBe(false);
		expect(getSubmission(db, 'g', s.id)).toBeNull();
		expect(getApplication(db, 'g', a.id)).toBeNull();
	});

	it('does not remove another server application', () => {
		const a = app('g', 'Staff');
		const s = must(reserve('g', a.id, 'u'));
		expect(removeApplication(db, 'h', a.id)).toBe(false);
		expect(getSubmission(db, 'g', s.id)).not.toBeNull();
	});

	it('forgetRole only touches the given server', () => {
		const a = app('g', 'Staff', 'r');
		const b = app('h', 'Staff', 'r');
		forgetRole(db, 'g', 'r');
		expect(getApplication(db, 'g', a.id)?.roleId).toBeNull();
		expect(getApplication(db, 'h', b.id)?.roleId).toBe('r');
	});
});

describe('questions', () => {
	it('adds up to five, trimmed', () => {
		const a = app('g', 'Staff');
		expect(addQuestion(db, 'g', a.id, ' One ')).toEqual(['One']);
		for (const q of ['2', '3', '4', '5']) addQuestion(db, 'g', a.id, q);
		expect(() => addQuestion(db, 'g', a.id, '6')).toThrow(
			'An application can have at most 5 questions.',
		);
		expect(() => addQuestion(db, 'g', a.id, '  ')).toThrow(
			'The question cannot be empty.',
		);
		expect(getApplication(db, 'g', a.id)?.questions).toHaveLength(5);
	});

	it('removes by position and keeps the order', () => {
		const a = app('g', 'Staff');
		for (const q of ['a', 'b', 'c']) addQuestion(db, 'g', a.id, q);
		expect(removeQuestion(db, 'g', a.id, 2)).toEqual(['a', 'c']);
		expect(() => removeQuestion(db, 'g', a.id, 6)).toThrow(
			'There is no question number 6.',
		);
		expect(() => removeQuestion(db, 'g', a.id, 3)).toThrow(
			'There is no question number 3.',
		);
	});

	it('reports a missing application', () => {
		expect(() => addQuestion(db, 'g', 1, 'x')).toThrow(
			'That application does not exist.',
		);
		expect(() => removeQuestion(db, 'g', 1, 1)).toThrow(
			'That application does not exist.',
		);
	});
});
