import type { EventHandler } from '../../core/module.js';
import { onAuditEntry, onMemberJoin } from './enforce.js';

// The handlers catch their own errors and log them.
export const protectionEvents: EventHandler[] = [
	{
		event: 'guildMemberAdd',
		async execute(ctx, member) {
			await onMemberJoin(ctx, member);
		},
	},
	{
		event: 'guildAuditLogEntryCreate',
		async execute(ctx, entry, guild) {
			await onAuditEntry(ctx, entry, guild);
		},
	},
];
