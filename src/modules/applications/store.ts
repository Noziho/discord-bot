import { and, asc, eq, isNull, lt, not, type SQL, sql } from 'drizzle-orm';
import { UserError } from '../../core/errors.js';
import type { Db } from '../../db/index.js';
import { application, applicationSubmission } from '../../db/schema.js';

export const MAX_APPLICATIONS = 25;
export const MAX_QUESTIONS = 5;
const ORPHAN_TTL_MS = 60_000;

export type Application = {
	id: number;
	guildId: string;
	name: string;
	channelId: string;
	roleId: string | null;
	questions: string[];
};

export type Answer = { question: string; answer: string };

export type Submission = {
	id: number;
	guildId: string;
	applicationId: number;
	userId: string;
	answers: Answer[];
	status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
	channelId: string | null;
	messageId: string | null;
	decidedBy: string | null;
	reason: string | null;
	decidedAt: Date | null;
	createdAt: Date;
};

type ApplicationRow = typeof application.$inferSelect;
type SubmissionRow = typeof applicationSubmission.$inferSelect;

function cleanName(name: string): string {
	const trimmed = name.trim();
	if (!trimmed) throw new UserError('The application name cannot be empty.');
	return trimmed;
}

// ASCII-only case folding (SQLite-like); good enough for application names.
function normalize(name: string): string {
	return name.trim().replace(/[A-Z]/g, (c) => c.toLowerCase());
}

function parseQuestions(raw: string): string[] {
	try {
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed)
			? parsed.filter((x): x is string => typeof x === 'string')
			: [];
	} catch {
		return [];
	}
}

function parseAnswers(raw: string): Answer[] {
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		const out: Answer[] = [];
		for (const x of parsed) {
			if (
				typeof x === 'object' &&
				x !== null &&
				typeof (x as Answer).question === 'string' &&
				typeof (x as Answer).answer === 'string'
			) {
				out.push({
					question: (x as Answer).question,
					answer: (x as Answer).answer,
				});
			}
		}
		return out;
	} catch {
		return [];
	}
}

function toApplication(row: ApplicationRow): Application {
	return {
		id: row.id,
		guildId: row.guildId,
		name: row.name,
		channelId: row.channelId,
		roleId: row.roleId,
		questions: parseQuestions(row.questions),
	};
}

function toSubmission(row: SubmissionRow): Submission {
	return {
		id: row.id,
		guildId: row.guildId,
		applicationId: row.applicationId,
		userId: row.userId,
		answers: parseAnswers(row.answers),
		status: row.status,
		channelId: row.channelId,
		messageId: row.messageId,
		decidedBy: row.decidedBy,
		reason: row.reason,
		decidedAt: row.decidedAt,
		createdAt: row.createdAt,
	};
}

// --- applications ---

export function listApplications(db: Db, guildId: string): Application[] {
	return db
		.select()
		.from(application)
		.where(eq(application.guildId, guildId))
		.orderBy(asc(application.id))
		.all()
		.map(toApplication);
}

export function getApplication(
	db: Db,
	guildId: string,
	id: number,
): Application | null {
	const row = db
		.select()
		.from(application)
		.where(and(eq(application.guildId, guildId), eq(application.id, id)))
		.get();
	return row ? toApplication(row) : null;
}

export function findApplication(
	db: Db,
	guildId: string,
	name: string,
): Application | null {
	const wanted = normalize(name);
	return (
		listApplications(db, guildId).find((a) => normalize(a.name) === wanted) ??
		null
	);
}

export function addApplication(
	db: Db,
	input: Omit<Application, 'id' | 'questions'>,
): Application {
	return db.transaction((tx) => {
		const name = cleanName(input.name);
		const existing = tx
			.select()
			.from(application)
			.where(eq(application.guildId, input.guildId))
			.all();
		const wanted = normalize(name);
		if (existing.some((a) => normalize(a.name) === wanted)) {
			throw new UserError('An application with that name already exists.');
		}
		if (existing.length >= MAX_APPLICATIONS) {
			throw new UserError('You can have at most 25 applications.');
		}
		const row = tx
			.insert(application)
			.values({
				guildId: input.guildId,
				name,
				channelId: input.channelId,
				roleId: input.roleId,
			})
			.returning()
			.get();
		return toApplication(row);
	});
}

export function updateApplication(
	db: Db,
	guildId: string,
	id: number,
	patch: Partial<Pick<Application, 'name' | 'channelId' | 'roleId'>>,
): Application {
	return db.transaction((tx) => {
		const current = tx
			.select()
			.from(application)
			.where(and(eq(application.guildId, guildId), eq(application.id, id)))
			.get();
		if (!current) throw new UserError('That application does not exist.');
		const set: Partial<typeof application.$inferInsert> = {};
		if (patch.name !== undefined) {
			const name = cleanName(patch.name);
			const wanted = normalize(name);
			const clash = tx
				.select()
				.from(application)
				.where(eq(application.guildId, guildId))
				.all()
				.some((a) => a.id !== id && normalize(a.name) === wanted);
			if (clash) {
				throw new UserError('An application with that name already exists.');
			}
			set.name = name;
		}
		if (patch.channelId !== undefined) set.channelId = patch.channelId;
		if (patch.roleId !== undefined) set.roleId = patch.roleId;
		if (Object.keys(set).length === 0) return toApplication(current);
		const row = tx
			.update(application)
			.set(set)
			.where(eq(application.id, id))
			.returning()
			.get();
		return toApplication(row);
	});
}

export function removeApplication(
	db: Db,
	guildId: string,
	id: number,
): boolean {
	return db.transaction((tx) => {
		const res = tx
			.delete(application)
			.where(and(eq(application.guildId, guildId), eq(application.id, id)))
			.run();
		if (res.changes === 0) return false;
		tx.delete(applicationSubmission)
			.where(
				and(
					eq(applicationSubmission.guildId, guildId),
					eq(applicationSubmission.applicationId, id),
				),
			)
			.run();
		return true;
	});
}

// --- questions ---

function writeQuestions(
	db: Db,
	guildId: string,
	id: number,
	change: (questions: string[]) => string[],
): string[] {
	return db.transaction((tx) => {
		const row = tx
			.select()
			.from(application)
			.where(and(eq(application.guildId, guildId), eq(application.id, id)))
			.get();
		if (!row) throw new UserError('That application does not exist.');
		const questions = change(parseQuestions(row.questions));
		tx.update(application)
			.set({ questions: JSON.stringify(questions) })
			.where(eq(application.id, id))
			.run();
		return questions;
	});
}

export function addQuestion(
	db: Db,
	guildId: string,
	id: number,
	text: string,
): string[] {
	return writeQuestions(db, guildId, id, (questions) => {
		const trimmed = text.trim();
		if (!trimmed) throw new UserError('The question cannot be empty.');
		if (questions.length >= MAX_QUESTIONS) {
			throw new UserError('An application can have at most 5 questions.');
		}
		return [...questions, trimmed];
	});
}

export function removeQuestion(
	db: Db,
	guildId: string,
	id: number,
	position: number,
): string[] {
	return writeQuestions(db, guildId, id, (questions) => {
		if (
			!Number.isInteger(position) ||
			position < 1 ||
			position > questions.length
		) {
			throw new UserError(`There is no question number ${position}.`);
		}
		return questions.filter((_, i) => i !== position - 1);
	});
}

export function forgetRole(db: Db, guildId: string, roleId: string): void {
	db.update(application)
		.set({ roleId: null })
		.where(
			and(eq(application.guildId, guildId), eq(application.roleId, roleId)),
		)
		.run();
}

// --- submissions ---

// A reservation whose message was never attached (crash) is an expired orphan.
function expiredOrphan(now: Date): SQL {
	return sql`${and(
		eq(applicationSubmission.status, 'pending'),
		isNull(applicationSubmission.messageId),
		lt(
			applicationSubmission.createdAt,
			new Date(now.getTime() - ORPHAN_TTL_MS),
		),
	)}`;
}

// One synchronous transaction: the check and the insert cannot interleave.
export function reserveSubmission(
	db: Db,
	input: {
		guildId: string;
		applicationId: number;
		userId: string;
		answers: Answer[];
	},
	now: Date = new Date(),
): { ok: true; submission: Submission } | { ok: false; existing: Submission } {
	return db.transaction((tx) => {
		// Self-heal: a reservation whose message was never attached (crash) expires.
		tx.delete(applicationSubmission)
			.where(
				and(
					eq(applicationSubmission.guildId, input.guildId),
					eq(applicationSubmission.userId, input.userId),
					expiredOrphan(now),
				),
			)
			.run();
		const existing = tx
			.select()
			.from(applicationSubmission)
			.where(
				and(
					eq(applicationSubmission.guildId, input.guildId),
					eq(applicationSubmission.userId, input.userId),
					eq(applicationSubmission.status, 'pending'),
				),
			)
			.orderBy(asc(applicationSubmission.id))
			.get();
		if (existing)
			return { ok: false as const, existing: toSubmission(existing) };
		const created = tx
			.insert(applicationSubmission)
			.values({
				guildId: input.guildId,
				applicationId: input.applicationId,
				userId: input.userId,
				answers: JSON.stringify(input.answers),
				status: 'pending',
				createdAt: now,
			})
			.returning()
			.get();
		return { ok: true as const, submission: toSubmission(created) };
	});
}

export function attachMessage(
	db: Db,
	id: number,
	channelId: string,
	messageId: string,
): boolean {
	const res = db
		.update(applicationSubmission)
		.set({ channelId, messageId })
		.where(eq(applicationSubmission.id, id))
		.run();
	return res.changes > 0;
}

export function deleteSubmission(db: Db, id: number): void {
	db.delete(applicationSubmission)
		.where(eq(applicationSubmission.id, id))
		.run();
}

export function findPending(
	db: Db,
	guildId: string,
	userId: string,
	now: Date = new Date(),
): Submission | null {
	const row = db
		.select()
		.from(applicationSubmission)
		.where(
			and(
				eq(applicationSubmission.guildId, guildId),
				eq(applicationSubmission.userId, userId),
				eq(applicationSubmission.status, 'pending'),
				not(expiredOrphan(now)),
			),
		)
		.orderBy(asc(applicationSubmission.id))
		.get();
	return row ? toSubmission(row) : null;
}

export function getSubmission(
	db: Db,
	guildId: string,
	id: number,
): Submission | null {
	const row = db
		.select()
		.from(applicationSubmission)
		.where(
			and(
				eq(applicationSubmission.guildId, guildId),
				eq(applicationSubmission.id, id),
			),
		)
		.get();
	return row ? toSubmission(row) : null;
}

export function decideSubmission(
	db: Db,
	id: number,
	decision: {
		status: 'accepted' | 'rejected';
		decidedBy: string;
		reason: string | null;
	},
	now: Date = new Date(),
): boolean {
	const res = db
		.update(applicationSubmission)
		.set({
			status: decision.status,
			decidedBy: decision.decidedBy,
			reason: decision.reason,
			decidedAt: now,
		})
		.where(
			and(
				eq(applicationSubmission.id, id),
				eq(applicationSubmission.status, 'pending'),
			),
		)
		.run();
	return res.changes > 0;
}

export function cancelByMessage(db: Db, messageId: string): boolean {
	const res = db
		.update(applicationSubmission)
		.set({ status: 'cancelled' })
		.where(
			and(
				eq(applicationSubmission.messageId, messageId),
				eq(applicationSubmission.status, 'pending'),
			),
		)
		.run();
	return res.changes > 0;
}

export function cancelByChannel(db: Db, channelId: string): number {
	const res = db
		.update(applicationSubmission)
		.set({ status: 'cancelled' })
		.where(
			and(
				eq(applicationSubmission.channelId, channelId),
				eq(applicationSubmission.status, 'pending'),
			),
		)
		.run();
	return res.changes;
}
