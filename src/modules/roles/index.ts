import {
	type GuildMember,
	type MessageComponentInteraction,
	MessageFlags,
} from 'discord.js';
import { apiCode } from '../../core/api-errors.js';
import { assignableIn } from '../../core/assignable-roles.js';
import { UserError } from '../../core/errors.js';
import type {
	BotContext,
	ComponentHandler,
	Module,
} from '../../core/module.js';
import { colorCommand, colorComponents } from './color-command.js';
import { rolesCommand } from './commands.js';
import { rolesEvents } from './events.js';
import {
	applyPlan,
	describeChange,
	planPanelClick,
	restrictPlan,
} from './panel.js';
import { getEntry, getPanel, listEntries } from './store.js';

const NOT_CONFIGURED = 'This option is no longer configured.';

/** Resolves the panel and the clicked role ids, or null when stale. */
function resolveClick(
	i: MessageComponentInteraction,
	ctx: BotContext,
	kind: string | undefined,
	rawId: string | undefined,
): { panelId: number; clicked: string[] } | null {
	const id = Number(rawId);
	if (!Number.isInteger(id)) return null;
	if (kind === 'btn' && i.isButton()) {
		const entry = getEntry(ctx.db, id);
		return entry ? { panelId: entry.panelId, clicked: [entry.roleId] } : null;
	}
	if (kind === 'menu' && i.isStringSelectMenu()) {
		const byId = new Map(listEntries(ctx.db, id).map((e) => [String(e.id), e]));
		const clicked = i.values.flatMap((v) => {
			const e = byId.get(v);
			return e ? [e.roleId] : [];
		});
		return clicked.length > 0 ? { panelId: id, clicked } : null;
	}
	return null;
}

async function handleClick(
	i: MessageComponentInteraction,
	ctx: BotContext,
	kind: string | undefined,
	rawId: string | undefined,
): Promise<void> {
	const guild = i.guild;
	const resolved = resolveClick(i, ctx, kind, rawId);
	const panel = resolved ? getPanel(ctx.db, resolved.panelId) : null;
	if (!guild || !resolved || !panel || panel.guildId !== guild.id) {
		throw new UserError(NOT_CONFIGURED);
	}
	// Acknowledge first: the API calls below can take longer than 3 seconds.
	// deferUpdate resets a select menu on screen; the answer is a follow-up.
	await i.deferUpdate();
	const member: GuildMember = await guild.members.fetch(i.user.id);
	const me = guild.members.me ?? (await guild.members.fetchMe());
	const current = new Set(member.roles.cache.keys());
	current.delete(guild.id);
	const plan = planPanelClick(
		panel.mode,
		listEntries(ctx.db, panel.id).map((e) => e.roleId),
		current,
		resolved.clicked,
	);
	// Roles may have changed since setup: re-check what the bot can grant.
	const allowed = new Set(
		assignableIn(guild, me, [...plan.add, ...plan.remove]),
	);
	const { add, remove } = restrictPlan(panel.mode, plan, allowed);
	const skipped =
		add.length + remove.length < plan.add.length + plan.remove.length;
	const final = applyPlan(current, { add, remove });
	try {
		if (final) await member.roles.set(final, 'Role panel');
	} catch (err) {
		if (apiCode(err) === 50013) {
			throw new UserError("I don't have permission to manage these roles.");
		}
		throw err;
	}
	await i.followUp({
		content:
			describeChange(add, remove) +
			(skipped ? ' Some roles could not be changed.' : ''),
		flags: MessageFlags.Ephemeral,
		allowedMentions: { parse: [] },
	});
}

const rolesComponents: ComponentHandler = {
	prefix: 'roles',
	async execute(i, ctx) {
		if (!i.isMessageComponent()) return;
		const [, kind, id] = i.customId.split(':');
		await handleClick(i, ctx, kind, id);
	},
};

export const rolesModule: Module = {
	name: 'roles',
	commands: [rolesCommand, colorCommand],
	components: [rolesComponents, colorComponents],
	events: rolesEvents,
};
