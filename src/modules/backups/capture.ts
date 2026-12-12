import fs from 'node:fs/promises';
import path from 'node:path';
import {
	type Guild,
	type GuildBasedChannel,
	OverwriteType,
	StickerFormatType,
} from 'discord.js';
import { UserError } from '../../core/errors.js';
import type { BotContext } from '../../core/module.js';
import { dataDir } from '../../core/paths.js';
import {
	assetFiles,
	type BackupAsset,
	type BackupChannel,
	type BackupData,
	type BackupOverwrite,
	parseBackupData,
	unusedAssets,
} from './rules.js';
import { type BackupRow, listBackups, saveBackup } from './store.js';

export const busyGuilds = new Set<string>();

const DOWNLOAD_TIMEOUT_MS = 10_000;
const DOWNLOAD_PARALLELISM = 4;

export function guildBackupDir(guildId: string): string {
	return path.join(dataDir(), 'backups', guildId);
}

type Job = { url: string; file: string };

async function exists(file: string): Promise<boolean> {
	try {
		await fs.access(file);
		return true;
	} catch {
		return false;
	}
}

async function download(dir: string, job: Job): Promise<boolean> {
	const target = path.join(dir, job.file);
	if (await exists(target)) return true;
	try {
		const res = await fetch(job.url, {
			signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
		});
		if (!res.ok) return false;
		await fs.mkdir(dir, { recursive: true });
		const tmp = `${target}.tmp`;
		await fs.writeFile(tmp, Buffer.from(await res.arrayBuffer()));
		await fs.rename(tmp, target);
		return true;
	} catch {
		return false;
	}
}

/** Runs the downloads with a fixed number of workers; returns the files that failed. */
async function downloadAll(dir: string, jobs: Job[]): Promise<Set<string>> {
	const failed = new Set<string>();
	const queue = [...jobs];
	const worker = async () => {
		for (let job = queue.shift(); job; job = queue.shift()) {
			if (!(await download(dir, job))) failed.add(job.file);
		}
	};
	await Promise.all(
		Array.from({ length: DOWNLOAD_PARALLELISM }, () => worker()),
	);
	return failed;
}

const stickerExtension = (format: StickerFormatType) =>
	format === StickerFormatType.Lottie
		? 'json'
		: format === StickerFormatType.GIF
			? 'gif'
			: 'png';

function captureChannel(c: GuildBasedChannel): BackupChannel | null {
	if (c.isThread() || !('permissionOverwrites' in c)) return null;
	const overwrites: BackupOverwrite[] = [
		...c.permissionOverwrites.cache.values(),
	].map((o) => ({
		id: o.id,
		type: o.type === OverwriteType.Role ? 'role' : 'member',
		allow: o.allow.bitfield.toString(),
		deny: o.deny.bitfield.toString(),
	}));
	return {
		id: c.id,
		type: c.type,
		name: c.name,
		position: 'rawPosition' in c ? c.rawPosition : 0,
		parentId: c.parentId,
		topic: 'topic' in c ? c.topic : null,
		nsfw: 'nsfw' in c ? c.nsfw : false,
		rateLimitPerUser: 'rateLimitPerUser' in c ? (c.rateLimitPerUser ?? 0) : 0,
		bitrate: 'bitrate' in c ? c.bitrate : null,
		userLimit: 'userLimit' in c ? c.userLimit : null,
		overwrites,
	};
}

export async function captureGuild(
	guild: Guild,
): Promise<{ data: BackupData; missingAssets: number }> {
	const [roles, channels, emojis, stickers] = await Promise.all([
		guild.roles.fetch(),
		guild.channels.fetch(),
		guild.emojis.fetch(),
		guild.stickers.fetch(),
	]);
	const jobs: Job[] = [];
	const asset = (id: string, name: string, file: string, url: string) => {
		jobs.push({ url, file });
		return { id, name, file: file as string | null } satisfies BackupAsset;
	};

	const iconHash = guild.icon;
	const iconAnimated = iconHash?.startsWith('a_') ?? false;
	const iconUrl = guild.iconURL({
		extension: iconAnimated ? 'gif' : 'png',
		size: 1024,
	});
	let iconFile: string | null = null;
	if (iconHash && iconUrl) {
		iconFile = `icon-${iconHash}.${iconAnimated ? 'gif' : 'png'}`;
		jobs.push({ url: iconUrl, file: iconFile });
	}

	const data: BackupData = {
		version: 1,
		guild: {
			name: guild.name,
			iconFile,
			verificationLevel: guild.verificationLevel,
			defaultMessageNotifications: guild.defaultMessageNotifications,
			explicitContentFilter: guild.explicitContentFilter,
			afkTimeout: guild.afkTimeout,
			afkChannelId: guild.afkChannelId,
			systemChannelId: guild.systemChannelId,
		},
		roles: [...roles.values()].map((r) => ({
			id: r.id,
			name: r.name,
			color: r.color,
			hoist: r.hoist,
			mentionable: r.mentionable,
			permissions: r.permissions.bitfield.toString(),
			position: r.position,
			managed: r.managed,
			everyone: r.id === guild.id,
		})),
		channels: [...channels.values()].flatMap((c) => {
			const captured = c ? captureChannel(c) : null;
			return captured ? [captured] : [];
		}),
		emojis: [...emojis.values()].map((e) => {
			const ext = e.animated ? 'gif' : 'png';
			return asset(
				e.id,
				e.name ?? e.id,
				`emoji-${e.id}.${ext}`,
				e.imageURL({ extension: ext }),
			);
		}),
		stickers: [...stickers.values()].map((s) => ({
			...asset(
				s.id,
				s.name,
				`sticker-${s.id}.${stickerExtension(s.format)}`,
				s.url,
			),
			tags: s.tags ?? '',
			description: s.description,
		})),
	};

	const failed = await downloadAll(guildBackupDir(guild.id), jobs);
	// A failed file is not on disk: record null so the backup says it is missing.
	if (iconFile && failed.has(iconFile)) data.guild.iconFile = null;
	for (const a of [...data.emojis, ...data.stickers]) {
		if (a.file && failed.has(a.file)) a.file = null;
	}
	const missingAssets = jobs.filter((j) => failed.has(j.file)).length;
	return { data, missingAssets };
}

/** Removes from disk the files no remaining backup of the guild uses. Never throws. */
export async function removeUnusedAssets(
	ctx: BotContext,
	guildId: string,
	removed: BackupRow[],
): Promise<void> {
	if (removed.length === 0) return;
	const parse = (row: BackupRow): BackupData | null => {
		try {
			return parseBackupData(row.data);
		} catch {
			return null;
		}
	};
	const remaining = listBackups(ctx.db, guildId).map(parse);
	if (remaining.includes(null)) {
		ctx.logger.warn({ guildId }, 'Damaged backup found, skipping file cleanup');
		return;
	}
	const files = unusedAssets(
		removed.flatMap((b) => {
			const data = parse(b);
			return data ? assetFiles(data) : [];
		}),
		remaining as BackupData[],
	);
	for (const file of new Set(files)) {
		try {
			await fs.rm(path.join(guildBackupDir(guildId), file), { force: true });
		} catch (err) {
			ctx.logger.warn({ err, file }, 'Could not remove backup file');
		}
	}
}

export async function createBackup(
	ctx: BotContext,
	guild: Guild,
	auto: boolean,
): Promise<BackupRow> {
	if (busyGuilds.has(guild.id)) {
		throw new UserError(
			'A backup is already running on this server. Try again in a few minutes.',
		);
	}
	busyGuilds.add(guild.id);
	try {
		const { data, missingAssets } = await captureGuild(guild);
		const { saved, pruned } = saveBackup(ctx.db, {
			guildId: guild.id,
			auto,
			data: JSON.stringify(data),
			roleCount: data.roles.filter((r) => !r.everyone).length,
			channelCount: data.channels.length,
			emojiCount: data.emojis.length,
			stickerCount: data.stickers.length,
			missingAssets,
		});
		await removeUnusedAssets(ctx, guild.id, pruned);
		return saved;
	} finally {
		busyGuilds.delete(guild.id);
	}
}
