import { eq } from 'drizzle-orm';
import type { Db } from './index.js';
import { guildConfig } from './schema.js';

export type GuildConfig = {
	guildId: string;
	logChannelId: string | null;
	modLogChannelId: string | null;
	reportChannelId: string | null;
	modRoleIds: string[];
	adminRoleIds: string[];
	dmOnSanction: boolean;
};

type GuildConfigPatch = Partial<Omit<GuildConfig, 'guildId'>>;

function defaults(guildId: string): GuildConfig {
	return {
		guildId,
		logChannelId: null,
		modLogChannelId: null,
		reportChannelId: null,
		modRoleIds: [],
		adminRoleIds: [],
		dmOnSanction: true,
	};
}

export function getGuildConfig(db: Db, guildId: string): GuildConfig {
	const row = db
		.select()
		.from(guildConfig)
		.where(eq(guildConfig.guildId, guildId))
		.get();
	if (!row) return defaults(guildId);
	return {
		guildId: row.guildId,
		logChannelId: row.logChannelId,
		modLogChannelId: row.modLogChannelId,
		reportChannelId: row.reportChannelId,
		modRoleIds: JSON.parse(row.modRoleIds) as string[],
		adminRoleIds: JSON.parse(row.adminRoleIds) as string[],
		dmOnSanction: row.dmOnSanction,
	};
}

export function updateGuildConfig(
	db: Db,
	guildId: string,
	patch: GuildConfigPatch,
): GuildConfig {
	const values: Partial<typeof guildConfig.$inferInsert> = {
		updatedAt: new Date(),
	};
	if (patch.logChannelId !== undefined)
		values.logChannelId = patch.logChannelId;
	if (patch.modLogChannelId !== undefined)
		values.modLogChannelId = patch.modLogChannelId;
	if (patch.reportChannelId !== undefined)
		values.reportChannelId = patch.reportChannelId;
	if (patch.modRoleIds !== undefined)
		values.modRoleIds = JSON.stringify(patch.modRoleIds);
	if (patch.adminRoleIds !== undefined)
		values.adminRoleIds = JSON.stringify(patch.adminRoleIds);
	if (patch.dmOnSanction !== undefined)
		values.dmOnSanction = patch.dmOnSanction;
	db.insert(guildConfig)
		.values({ guildId, ...values })
		.onConflictDoUpdate({ target: guildConfig.guildId, set: values })
		.run();
	return getGuildConfig(db, guildId);
}

export function addRole(
	db: Db,
	guildId: string,
	list: 'mod' | 'admin',
	roleId: string,
): GuildConfig {
	const config = getGuildConfig(db, guildId);
	const key = list === 'mod' ? 'modRoleIds' : 'adminRoleIds';
	if (config[key].includes(roleId)) return config;
	return updateGuildConfig(db, guildId, { [key]: [...config[key], roleId] });
}

export function removeRole(
	db: Db,
	guildId: string,
	list: 'mod' | 'admin',
	roleId: string,
): GuildConfig {
	const config = getGuildConfig(db, guildId);
	const key = list === 'mod' ? 'modRoleIds' : 'adminRoleIds';
	return updateGuildConfig(db, guildId, {
		[key]: config[key].filter((id) => id !== roleId),
	});
}
