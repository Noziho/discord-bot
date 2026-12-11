import {
	type ChatInputCommandInteraction,
	type Guild,
	type GuildMember,
	InteractionContextType,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder,
} from 'discord.js';
import { apiCode } from '../../core/api-errors.js';
import { assignableIn } from '../../core/assignable-roles.js';
import { successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type {
	BotContext,
	ComponentHandler,
	SlashCommand,
} from '../../core/module.js';
import { formatColor, parseColor } from '../../core/parse.js';
import { COMMAND_ACCESS, hasLevel } from '../../core/permissions.js';
import { actorFromInteraction } from '../../core/registry.js';
import { getGuildConfig } from '../../db/guild-config.js';
import { canGrantColor, colorMenu, planColorChange } from './color.js';
import { requireGuild } from './commands.js';
import { applyPlan } from './panel.js';
import {
	addColor,
	assertCanAddColor,
	deleteColor,
	getColor,
	listColors,
} from './store.js';

const NO_PERMISSION = "You don't have permission to use this command.";
const UNAVAILABLE = 'This color is no longer available.';

function requirePaletteAccess(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): void {
	const { level, native } = COMMAND_ACCESS['color palette'] as {
		level: 'admin';
		native: bigint;
	};
	if (
		!hasLevel(
			actorFromInteraction(i),
			getGuildConfig(ctx.db, guild.id),
			level,
			native,
		)
	) {
		throw new UserError(NO_PERMISSION);
	}
}

async function reply(
	i: ChatInputCommandInteraction,
	description: string,
): Promise<void> {
	const payload = {
		embeds: [successEmbed(description)],
		allowedMentions: { parse: [] as never[] },
	};
	if (i.deferred) await i.editReply(payload);
	else await i.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

async function pick(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const menu = colorMenu(listColors(ctx.db, guild.id));
	if (!menu) {
		await i.reply({
			content: 'No colors are available yet.',
			flags: MessageFlags.Ephemeral,
		});
		return;
	}
	await i.reply({
		components: [menu],
		flags: MessageFlags.Ephemeral,
	});
}

async function paletteAdd(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const name = i.options.getString('name', true).trim();
	if (name.length < 1 || name.length > 32) {
		throw new UserError('The name must be 1 to 32 characters long.');
	}
	const color = parseColor(i.options.getString('hex', true));
	if (color === null) {
		throw new UserError('Invalid color. Use a hex code like #FF5733.');
	}
	const me = guild.members.me ?? (await guild.members.fetchMe());
	if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
		throw new UserError('I need the Manage Roles permission.');
	}
	// Validate before creating anything on Discord.
	assertCanAddColor(ctx.db, guild.id, name);
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	const role = await guild.roles.create({
		name,
		color,
		permissions: [],
		mentionable: false,
		reason: `Color palette: added by ${i.user.tag}`,
	});
	let positioned = true;
	try {
		await guild.roles.setPosition(role, me.roles.highest.position - 1);
	} catch (err) {
		positioned = false;
		ctx.logger.warn({ err, roleId: role.id }, 'Could not position color role');
	}
	try {
		addColor(ctx.db, { guildId: guild.id, name, color, roleId: role.id });
	} catch (err) {
		await role
			.delete('Color palette: rollback')
			.catch((deleteErr) =>
				ctx.logger.warn(
					{ err: deleteErr, roleId: role.id },
					'Failed to delete color role after error',
				),
			);
		throw err;
	}
	await reply(
		i,
		`Added the color **${name}** (${formatColor(color)}).${
			positioned
				? ''
				: " I couldn't move its role under mine, so it may not show — move it manually in Server Settings → Roles."
		}`,
	);
}

async function paletteRemove(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const name = i.options.getString('name', true).trim().toLowerCase();
	const found = listColors(ctx.db, guild.id).find(
		(c) => c.name.toLowerCase() === name,
	);
	if (!found) throw new UserError('No color with that name.');
	try {
		await guild.roles.delete(found.roleId, 'Color palette: removed');
	} catch (err) {
		// A role that is already gone is fine; anything else keeps the entry.
		if (apiCode(err) !== 10011) throw err;
	}
	deleteColor(ctx.db, found.id);
	const removed = found;
	await reply(i, `Removed the color **${removed.name}**.`);
}

export const colorCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('color')
		.setDescription('Choose your name color')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s.setName('pick').setDescription('Pick a color from the palette'),
		)
		.addSubcommandGroup((g) =>
			g
				.setName('palette')
				.setDescription('Manage the color palette')
				.addSubcommand((s) =>
					s
						.setName('add')
						.setDescription('Add a color to the palette')
						.addStringOption((o) =>
							o
								.setName('name')
								.setDescription('Color name')
								.setMaxLength(32)
								.setRequired(true),
						)
						.addStringOption((o) =>
							o
								.setName('hex')
								.setDescription('Hex code, like #FF5733')
								.setMaxLength(7)
								.setRequired(true),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('remove')
						.setDescription('Remove a color from the palette')
						.addStringOption((o) =>
							o.setName('name').setDescription('Color name').setRequired(true),
						),
				),
		),
	access: COMMAND_ACCESS.color as { level: 'everyone' },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		if (i.options.getSubcommandGroup() === 'palette') {
			requirePaletteAccess(i, ctx, guild);
			if (i.options.getSubcommand() === 'add') await paletteAdd(i, ctx, guild);
			else await paletteRemove(i, ctx, guild);
		} else {
			await pick(i, ctx, guild);
		}
	},
};

export const colorComponents: ComponentHandler = {
	prefix: 'color',
	async execute(i, ctx) {
		if (!i.isStringSelectMenu()) return;
		const guild = i.guild;
		if (!guild) throw new UserError(UNAVAILABLE);
		const choice = i.values[0];
		const chosen = choice === 'none' ? null : getColor(ctx.db, Number(choice));
		if (choice !== 'none' && (!chosen || chosen.guildId !== guild.id)) {
			throw new UserError(UNAVAILABLE);
		}
		if (chosen && !guild.roles.cache.has(chosen.roleId)) {
			deleteColor(ctx.db, chosen.id);
			throw new UserError(UNAVAILABLE);
		}
		// Acknowledge first: the API calls below can take longer than 3 seconds.
		await i.deferUpdate();
		const member: GuildMember = await guild.members.fetch(i.user.id);
		const me = guild.members.me ?? (await guild.members.fetchMe());
		const palette = listColors(ctx.db, guild.id).map((c) => c.roleId);
		const current = new Set(member.roles.cache.keys());
		current.delete(guild.id);
		const plan = planColorChange(palette, current, chosen?.roleId ?? null);
		const allowed = new Set(
			assignableIn(guild, me, [
				...plan.add,
				...plan.remove,
				...(chosen ? [chosen.roleId] : []),
			]),
		);
		if (!canGrantColor(chosen?.roleId ?? null, allowed)) {
			throw new UserError("I can't give you this color.");
		}
		const add = plan.add.filter((id) => allowed.has(id));
		const remove = plan.remove.filter((id) => allowed.has(id));
		const final = applyPlan(current, { add, remove });
		try {
			if (final) await member.roles.set(final, 'Color picker');
		} catch (err) {
			if (apiCode(err) === 50013) {
				throw new UserError("I don't have permission to manage these roles.");
			}
			throw err;
		}
		let content: string;
		if (chosen) content = `Your color is now **${chosen.name}**.`;
		else if (remove.length < plan.remove.length) {
			content = "I couldn't remove your color.";
		} else content = 'Your color was removed.';
		await i.editReply({
			content,
			components: [],
			allowedMentions: { parse: [] },
		});
	},
};
