import type { GuildConfig } from '../../db/guild-config.js';

const channel = (id: string | null) => (id ? `<#${id}>` : 'not set');
const roles = (ids: string[]) =>
	ids.length > 0 ? ids.map((id) => `<@&${id}>`).join(', ') : 'none';

export function formatConfig(config: GuildConfig): string {
	return [
		`**Log channel:** ${channel(config.logChannelId)}`,
		`**Moderation log channel:** ${channel(config.modLogChannelId)}`,
		`**Reports channel:** ${channel(config.reportChannelId)}`,
		`**Moderator roles:** ${roles(config.modRoleIds)}`,
		`**Admin roles:** ${roles(config.adminRoleIds)}`,
		`**DM on sanction:** ${config.dmOnSanction ? 'enabled' : 'disabled'}`,
	].join('\n');
}
