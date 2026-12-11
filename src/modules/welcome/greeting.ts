import { fetchBackground, fetchImage } from '../../core/canvas/fetch-image.js';
import { renderGreetingCard } from '../../core/canvas/greeting-card.js';
import type { GreetingConfig } from '../../db/greeting-config.js';
import { renderTemplate, type TemplateVars } from './template.js';

export type GreetingKind = 'welcome' | 'goodbye' | 'boost';
export type GreetingTarget = TemplateVars & { avatarUrl: string };

export type GreetingDeps = {
	fetchAvatar?: (url: string) => Promise<Buffer | null>;
	fetchBg?: (url: string) => Promise<Buffer | null>;
};

export type GreetingPayload = {
	content: string;
	files: { attachment: Buffer; name: 'greeting.png' }[];
	allowedMentions: { users: string[] };
};

async function safeFetch(
	fn: (url: string) => Promise<Buffer | null>,
	url: string,
): Promise<Buffer | null> {
	try {
		return await fn(url);
	} catch {
		return null;
	}
}

/** Builds the message (and optional card) for a greeting. Only the member can be pinged. */
export async function buildGreeting(
	kind: GreetingKind,
	cfg: GreetingConfig,
	t: GreetingTarget,
	deps: GreetingDeps = {},
): Promise<GreetingPayload> {
	const fetchAvatar = deps.fetchAvatar ?? fetchImage;
	const fetchBg = deps.fetchBg ?? fetchBackground;

	const template =
		kind === 'welcome'
			? cfg.welcomeMessage
			: kind === 'goodbye'
				? cfg.goodbyeMessage
				: cfg.boostMessage;
	const payload: GreetingPayload = {
		content: renderTemplate(template, t),
		files: [],
		allowedMentions: { users: [t.userId] },
	};
	if (kind === 'boost') return payload;

	const withImage = kind === 'welcome' ? cfg.welcomeImage : cfg.goodbyeImage;
	if (!withImage) return payload;

	const bgUrl =
		kind === 'welcome' ? cfg.welcomeBackground : cfg.goodbyeBackground;
	const [avatar, background] = await Promise.all([
		safeFetch(fetchAvatar, t.avatarUrl),
		bgUrl ? safeFetch(fetchBg, bgUrl) : Promise.resolve(null),
	]);
	try {
		const attachment = await renderGreetingCard({
			title:
				kind === 'welcome' ? `Welcome ${t.username}` : `Goodbye ${t.username}`,
			subtitle:
				kind === 'welcome'
					? `Member #${t.count}`
					: `We now have ${t.count} members`,
			avatar,
			background,
		});
		payload.files.push({ attachment, name: 'greeting.png' });
	} catch {
		// A broken card must never prevent the text message from being sent.
	}
	return payload;
}

/** Keeps, in order, the roles the bot can actually grant. */
export function assignableRoleIds(
	roleIds: string[],
	roles: Map<string, { position: number; managed: boolean }>,
	botTopPosition: number,
	guildId: string,
): string[] {
	return roleIds.filter((id) => {
		if (id === guildId) return false;
		const role = roles.get(id);
		return !!role && !role.managed && role.position < botTopPosition;
	});
}

export function autoroleTiming(member: {
	pending: boolean;
}): 'now' | 'on_screening_pass' {
	return member.pending ? 'on_screening_pass' : 'now';
}

/** True only when the previous value is known to be null and the new one is set. */
export function isNewBoost(
	oldPremiumSince: Date | null | undefined,
	newPremiumSince: Date | null,
): boolean {
	return oldPremiumSince === null && newPremiumSince !== null;
}
