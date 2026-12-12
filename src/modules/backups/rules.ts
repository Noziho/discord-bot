import path from 'node:path';
import { ChannelType } from 'discord.js';
import { UserError } from '../../core/errors.js';
import { truncate } from '../../core/text.js';

export const BACKUP_VERSION = 1;

export type BackupOverwrite = {
	id: string;
	type: 'role' | 'member';
	allow: string;
	deny: string;
};
export type BackupRole = {
	id: string;
	name: string;
	color: number;
	hoist: boolean;
	mentionable: boolean;
	permissions: string;
	position: number;
	managed: boolean;
	everyone: boolean;
};
export type BackupChannel = {
	id: string;
	type: number;
	name: string;
	position: number;
	parentId: string | null;
	topic: string | null;
	nsfw: boolean;
	rateLimitPerUser: number;
	bitrate: number | null;
	userLimit: number | null;
	overwrites: BackupOverwrite[];
};
export type BackupAsset = { id: string; name: string; file: string | null };
export type BackupData = {
	version: typeof BACKUP_VERSION;
	guild: {
		name: string;
		iconFile: string | null;
		verificationLevel: number;
		defaultMessageNotifications: number;
		explicitContentFilter: number;
		afkTimeout: number;
		afkChannelId: string | null;
		systemChannelId: string | null;
	};
	roles: BackupRole[];
	channels: BackupChannel[];
	emojis: BackupAsset[];
	stickers: (BackupAsset & { tags: string; description: string | null })[];
};

export type LoadResult = {
	rolesDeleted: number;
	rolesCreated: number;
	channelsDeleted: number;
	channelsCreated: number;
	emojisCreated: number;
	stickersCreated: number;
	failures: string[];
};

const DAMAGED = 'This backup is damaged or comes from an unsupported version.';

// shortcut: only version is checked, the data is our own; add schema validation if backups become importable.
export function parseBackupData(json: string): BackupData {
	let data: unknown;
	try {
		data = JSON.parse(json);
	} catch {
		throw new UserError(DAMAGED);
	}
	if (
		typeof data !== 'object' ||
		data === null ||
		(data as { version?: unknown }).version !== BACKUP_VERSION
	) {
		throw new UserError(DAMAGED);
	}
	return data as BackupData;
}

// Discord puts each new role at the bottom, so creating from highest to lowest reproduces the order.
export function roleCreateOrder(roles: BackupRole[]): BackupRole[] {
	return roles
		.filter((r) => !r.everyone && !r.managed)
		.sort((a, b) => b.position - a.position);
}

export function channelCreateOrder(channels: BackupChannel[]): BackupChannel[] {
	const isCategory = (c: BackupChannel) => c.type === ChannelType.GuildCategory;
	const byPosition = (a: BackupChannel, b: BackupChannel) =>
		a.position - b.position;
	return [
		...channels.filter(isCategory).sort(byPosition),
		...channels.filter((c) => !isCategory(c)).sort(byPosition),
	];
}

export function mapOverwrites(
	overwrites: BackupOverwrite[],
	roleMap: ReadonlyMap<string, string>,
	oldEveryoneId: string,
	newEveryoneId: string,
): BackupOverwrite[] {
	const result: BackupOverwrite[] = [];
	for (const o of overwrites) {
		if (o.type === 'member') {
			result.push(o);
			continue;
		}
		const id = o.id === oldEveryoneId ? newEveryoneId : roleMap.get(o.id);
		if (id !== undefined) result.push({ ...o, id });
	}
	return result;
}

// Asset names come from our own data, but never let one point outside the backup folder.
export const isSafeFileName = (f: string): boolean => path.basename(f) === f;

export function assetFiles(data: BackupData): string[] {
	return [
		data.guild.iconFile,
		...data.emojis.map((e) => e.file),
		...data.stickers.map((s) => s.file),
	].filter((f): f is string => f !== null && isSafeFileName(f));
}

export function unusedAssets(
	files: string[],
	remaining: BackupData[],
): string[] {
	const used = new Set(remaining.flatMap(assetFiles));
	return files.filter((f) => !used.has(f));
}

export function backupSummary(row: {
	roleCount: number;
	channelCount: number;
	emojiCount: number;
	stickerCount: number;
	missingAssets: number;
}): string {
	const base = `${row.roleCount} roles, ${row.channelCount} channels, ${row.emojiCount} emojis, ${row.stickerCount} stickers`;
	return row.missingAssets > 0
		? `${base} (${row.missingAssets} images missing)`
		: base;
}

export function loadReportText(
	id: number,
	guildName: string,
	r: LoadResult,
): string {
	const lines = [
		`Backup #${id} was loaded on ${guildName}.`,
		`Roles: ${r.rolesDeleted} deleted, ${r.rolesCreated} created.`,
		`Channels: ${r.channelsDeleted} deleted, ${r.channelsCreated} created.`,
		`Emojis: ${r.emojisCreated} created. Stickers: ${r.stickersCreated} created.`,
	];
	if (r.failures.length > 0) {
		lines.push('Problems:', ...r.failures.slice(0, 10).map((f) => `- ${f}`));
		if (r.failures.length > 10)
			lines.push(`…and ${r.failures.length - 10} more.`);
	}
	return truncate(lines.join('\n'), 2000);
}
