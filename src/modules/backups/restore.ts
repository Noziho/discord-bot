import fs from 'node:fs/promises';
import path from 'node:path';
import {
	ChannelType,
	type Guild,
	type GuildChannelCreateOptions,
	OverwriteType,
	type Role,
} from 'discord.js';
import type { BotContext } from '../../core/module.js';
import { truncate } from '../../core/text.js';
import {
	type BackupChannel,
	type BackupData,
	channelCreateOrder,
	isSafeFileName,
	type LoadResult,
	mapOverwrites,
	roleCreateOrder,
} from './rules.js';

const REASON = 'Backup load';

const SUPPORTED_TYPES: number[] = [
	ChannelType.GuildText,
	ChannelType.GuildVoice,
	ChannelType.GuildCategory,
	ChannelType.GuildAnnouncement,
	ChannelType.GuildStageVoice,
	ChannelType.GuildForum,
];

const isVoice = (type: number) =>
	type === ChannelType.GuildVoice || type === ChannelType.GuildStageVoice;

async function exists(file: string): Promise<boolean> {
	try {
		await fs.access(file);
		return true;
	} catch {
		return false;
	}
}

// Fields only make sense for some channel types; Discord rejects the others.
export function typeFields(
	c: BackupChannel,
	type: number,
	maxBitrate = Number.POSITIVE_INFINITY,
) {
	const text =
		type === ChannelType.GuildText ||
		type === ChannelType.GuildAnnouncement ||
		type === ChannelType.GuildForum;
	return {
		...(text && c.topic !== null ? { topic: c.topic } : {}),
		...(text || isVoice(type) ? { nsfw: c.nsfw } : {}),
		// Announcement channels do not accept a slow mode.
		...(type === ChannelType.GuildText ||
		type === ChannelType.GuildForum ||
		isVoice(type)
			? { rateLimitPerUser: c.rateLimitPerUser }
			: {}),
		...(isVoice(type) && c.bitrate !== null
			? { bitrate: Math.min(c.bitrate, maxBitrate) }
			: {}),
		...(isVoice(type) && c.userLimit !== null
			? { userLimit: c.userLimit }
			: {}),
	};
}

export async function restoreBackup(
	_ctx: BotContext,
	guild: Guild,
	data: BackupData,
	dir: string,
): Promise<LoadResult> {
	const result: LoadResult = {
		rolesDeleted: 0,
		rolesCreated: 0,
		channelsDeleted: 0,
		channelsCreated: 0,
		emojisCreated: 0,
		stickersCreated: 0,
		failures: [],
	};
	const fail = (line: string) => result.failures.push(line);

	// 1. Server settings
	try {
		const iconFile = data.guild.iconFile;
		const iconOk =
			iconFile !== null &&
			isSafeFileName(iconFile) &&
			(await exists(path.join(dir, iconFile)));
		if (iconFile !== null && !iconOk) fail('Server icon file is missing.');
		await guild.edit({
			name: data.guild.name,
			defaultMessageNotifications: data.guild.defaultMessageNotifications,
			afkTimeout: data.guild.afkTimeout,
			// null clears the current icon when the backup has none.
			icon:
				iconFile === null
					? null
					: iconOk
						? path.join(dir, iconFile)
						: undefined,
			reason: REASON,
		});
	} catch {
		fail('Could not restore the server name, icon or notifications.');
	}
	try {
		await guild.edit({
			verificationLevel: data.guild.verificationLevel,
			explicitContentFilter: data.guild.explicitContentFilter,
			reason: REASON,
		});
	} catch {
		fail(
			'Could not restore the verification level or content filter (community servers require them).',
		);
	}

	// 2. Delete channels
	try {
		const channels = await guild.channels.fetch();
		for (const channel of channels.values()) {
			if (!channel) continue;
			try {
				await channel.delete(REASON);
				result.channelsDeleted++;
			} catch {
				fail(`Could not delete channel ${channel.name}.`);
			}
		}
	} catch {
		fail('Could not list the channels to delete.');
	}

	// 3. Delete roles
	const kept = new Set<string>();
	const keptNames: string[] = [];
	let top = 0;
	let rolesListed = false;
	try {
		const me = guild.members.me ?? (await guild.members.fetchMe());
		top = me.roles.highest.position;
		const roles = await guild.roles.fetch();
		rolesListed = true;
		for (const role of roles.values()) {
			if (role.id === guild.id) continue;
			if (role.managed || role.position >= top) {
				kept.add(role.id);
				keptNames.push(role.name);
				continue;
			}
			try {
				await role.delete(REASON);
				result.rolesDeleted++;
			} catch {
				kept.add(role.id);
				keptNames.push(role.name);
				fail(`Could not delete role ${role.name}.`);
			}
		}
	} catch {
		fail('Could not list the roles to delete.');
	}

	// 4. Roles
	const roleMap = new Map<string, string>();
	const oldEveryone = data.roles.find((r) => r.everyone);
	try {
		if (oldEveryone) {
			await guild.roles.everyone.setPermissions(
				BigInt(oldEveryone.permissions),
				REASON,
			);
		}
	} catch {
		fail('Could not restore the @everyone permissions.');
	}
	for (const r of data.roles) {
		// A role that survived the deletion keeps its id: map to itself, do not duplicate it.
		if (kept.has(r.id)) roleMap.set(r.id, r.id);
	}
	if (!rolesListed)
		fail('Roles were not recreated because they could not be listed.');
	for (const r of rolesListed ? roleCreateOrder(data.roles) : []) {
		if (kept.has(r.id)) continue;
		try {
			const created = await guild.roles.create({
				name: r.name,
				color: r.color,
				hoist: r.hoist,
				mentionable: r.mentionable,
				permissions: BigInt(r.permissions),
				reason: REASON,
			});
			roleMap.set(r.id, created.id);
			result.rolesCreated++;
		} catch {
			fail(`Could not create role ${r.name}.`);
		}
	}

	// Put the new roles back in the backup's order, reusing the slots they now occupy.
	if (rolesListed) {
		try {
			const targets = data.roles
				.filter((r) => !r.everyone)
				.sort((a, b) => a.position - b.position)
				.map((r) => guild.roles.cache.get(roleMap.get(r.id) ?? ''))
				.filter(
					(role): role is Role => role !== undefined && role.position < top,
				);
			const slots = targets.map((role) => role.position).sort((a, b) => a - b);
			await guild.roles.setPositions(
				targets.map((role, n) => ({ role, position: slots[n] as number })),
			);
		} catch {
			fail('Could not restore the role order.');
		}
	}

	// 5. Channels
	const channelMap = new Map<string, string>();
	const oldEveryoneId = oldEveryone?.id ?? guild.id;
	for (const c of channelCreateOrder(data.channels)) {
		if (!SUPPORTED_TYPES.includes(c.type)) {
			fail(`Channel ${c.name} has an unsupported type.`);
			continue;
		}
		const permissionOverwrites = mapOverwrites(
			c.overwrites,
			roleMap,
			oldEveryoneId,
			guild.id,
		).map((o) => ({
			id: o.id,
			type: o.type === 'role' ? OverwriteType.Role : OverwriteType.Member,
			allow: BigInt(o.allow),
			deny: BigInt(o.deny),
		}));
		const parent = c.parentId ? channelMap.get(c.parentId) : undefined;
		const create = (type: number) =>
			guild.channels.create({
				name: c.name,
				type,
				...(parent ? { parent } : {}),
				...typeFields(c, type, guild.maximumBitrate),
				permissionOverwrites,
				reason: REASON,
			} as GuildChannelCreateOptions);
		try {
			let created: Awaited<ReturnType<typeof create>>;
			try {
				created = await create(c.type);
			} catch (err) {
				if (c.type !== ChannelType.GuildAnnouncement) throw err;
				// Announcement channels need a community server; fall back to text.
				created = await create(ChannelType.GuildText);
			}
			channelMap.set(c.id, created.id);
			result.channelsCreated++;
		} catch {
			fail(`Could not create channel ${c.name}.`);
		}
	}

	// 6. AFK and system channels
	try {
		const afk = data.guild.afkChannelId
			? channelMap.get(data.guild.afkChannelId)
			: undefined;
		const system = data.guild.systemChannelId
			? channelMap.get(data.guild.systemChannelId)
			: undefined;
		if (afk || system) {
			await guild.edit({
				...(afk ? { afkChannel: afk } : {}),
				...(system ? { systemChannel: system } : {}),
				reason: REASON,
			});
		}
	} catch {
		fail('Could not set the AFK and system channels.');
	}

	// 7. Emojis and stickers
	for (const e of data.emojis) {
		if (guild.emojis.cache.some((x) => x.name === e.name)) continue;
		try {
			if (
				e.file === null ||
				!isSafeFileName(e.file) ||
				!(await exists(path.join(dir, e.file)))
			) {
				throw new Error('missing file');
			}
			await guild.emojis.create({
				attachment: path.join(dir, e.file),
				name: e.name,
				reason: REASON,
			});
			result.emojisCreated++;
		} catch {
			fail(`Could not create emoji ${e.name}.`);
		}
	}
	for (const s of data.stickers) {
		if (guild.stickers.cache.some((x) => x.name === s.name)) continue;
		try {
			if (
				s.file === null ||
				!isSafeFileName(s.file) ||
				!(await exists(path.join(dir, s.file)))
			) {
				throw new Error('missing file');
			}
			await guild.stickers.create({
				file: path.join(dir, s.file),
				name: s.name,
				tags: s.tags,
				description: s.description ?? undefined,
				reason: REASON,
			});
			result.stickersCreated++;
		} catch {
			fail(`Could not create sticker ${s.name}.`);
		}
	}

	if (keptNames.length > 0) {
		fail(
			truncate(
				`Kept ${keptNames.length} role(s): ${keptNames.join(', ')}.`,
				300,
			),
		);
	}
	return result;
}
