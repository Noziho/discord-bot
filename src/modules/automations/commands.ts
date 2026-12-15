import {
	ChannelType,
	type ChatInputCommandInteraction,
	InteractionContextType,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder,
	type SlashCommandChannelOption,
	type SlashCommandRoleOption,
	type SlashCommandStringOption,
} from 'discord.js';
import { MAX_TIMEOUT_SECONDS, parseDuration } from '../../core/duration.js';
import { infoEmbed, successEmbed } from '../../core/embeds.js';
import { parseEmojiInput } from '../../core/emoji.js';
import { UserError } from '../../core/errors.js';
import type { SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { checkRoleForSetup } from '../../core/role-setup.js';
import { truncate } from '../../core/text.js';
import {
	type Action,
	actionAllowed,
	type Condition,
	conditionAllowed,
	TRIGGERS,
	type Trigger,
} from './rules.js';
import {
	addAction,
	addCondition,
	createAutomation,
	deleteAutomation,
	getAutomation,
	listAutomations,
	setEnabled,
} from './store.js';

const CONDITION_TYPES = [
	'channel',
	'has-role',
	'lacks-role',
	'contains',
	'emoji',
] as const;
const ACTION_TYPES = [
	'send',
	'dm',
	'add-role',
	'remove-role',
	'react',
	'delete',
	'timeout',
] as const;

const nameOption = (o: SlashCommandStringOption) =>
	o
		.setName('name')
		.setDescription('Automation name')
		.setMinLength(1)
		.setMaxLength(50)
		.setRequired(true);

const needs = (option: string) =>
	new UserError(`This condition needs the ${option} option.`);

function conditionFrom(
	i: ChatInputCommandInteraction,
	type: (typeof CONDITION_TYPES)[number],
): Condition {
	switch (type) {
		case 'channel': {
			const ch = i.options.getChannel('channel');
			if (!ch) throw needs('channel');
			return { type, channelId: ch.id };
		}
		case 'has-role':
		case 'lacks-role': {
			const r = i.options.getRole('role');
			if (!r) throw needs('role');
			return { type, roleId: r.id };
		}
		case 'contains': {
			const text = i.options.getString('text');
			if (!text) throw needs('text');
			return { type, text };
		}
		case 'emoji': {
			const e = i.options.getString('emoji');
			if (!e) throw needs('emoji');
			const parsed = parseEmojiInput(e);
			if (!parsed) throw new UserError('Invalid emoji.');
			return { type, emoji: parsed.value };
		}
	}
}

async function actionFrom(
	i: ChatInputCommandInteraction,
	type: (typeof ACTION_TYPES)[number],
): Promise<Action> {
	const need = (option: string) =>
		new UserError(`This action needs the ${option} option.`);
	switch (type) {
		case 'send': {
			const ch = i.options.getChannel('channel');
			const text = i.options.getString('text');
			if (!ch) throw need('channel');
			if (!text) throw need('text');
			const guild = i.guild;
			const real = guild?.channels.cache.get(ch.id);
			const me = guild?.members.me;
			if (
				!real?.isTextBased() ||
				!me ||
				!real
					.permissionsFor(me)
					?.has([
						PermissionFlagsBits.ViewChannel,
						PermissionFlagsBits.SendMessages,
					])
			) {
				throw new UserError("I can't send messages in that channel.");
			}
			if (guild && guild.ownerId !== i.user.id) {
				const caller = await guild.members.fetch(i.user.id);
				if (
					!real.permissionsFor(caller)?.has(PermissionFlagsBits.ViewChannel)
				) {
					throw new UserError("You can't access that channel.");
				}
			}
			return { type, channelId: ch.id, text };
		}
		case 'dm': {
			const text = i.options.getString('text');
			if (!text) throw need('text');
			return { type, text };
		}
		case 'add-role':
		case 'remove-role': {
			if (!i.options.getRole('role')) throw need('role');
			if (!i.guild) throw new UserError('This command only works in a server.');
			const role = await checkRoleForSetup(i, i.guild);
			return { type, roleId: role.id };
		}
		case 'react': {
			const e = i.options.getString('emoji');
			if (!e) throw need('emoji');
			const parsed = parseEmojiInput(e);
			if (!parsed) throw new UserError('Invalid emoji.');
			return { type, emoji: parsed.value };
		}
		case 'delete':
			return { type };
		case 'timeout': {
			const d = i.options.getString('duration');
			if (!d) throw need('duration');
			const seconds = parseDuration(d);
			if (seconds === null || seconds < 60 || seconds > MAX_TIMEOUT_SECONDS) {
				throw new UserError(
					'The duration must be between 1 minute and 28 days.',
				);
			}
			return { type, seconds };
		}
	}
}

const channelOption = (o: SlashCommandChannelOption) =>
	o.setName('channel').setDescription('Channel');
const roleOption = (o: SlashCommandRoleOption) =>
	o.setName('role').setDescription('Role');
const emojiOption = (o: SlashCommandStringOption) =>
	o.setName('emoji').setDescription('Emoji');

export const automationCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('automation')
		.setDescription('Manage automations (when something happens, do things)')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s
				.setName('create')
				.setDescription('Create an automation (disabled)')
				.addStringOption(nameOption)
				.addStringOption((o) =>
					o
						.setName('trigger')
						.setDescription('What starts it')
						.addChoices(...TRIGGERS.map((t) => ({ name: t, value: t })))
						.setRequired(true),
				)
				.addRoleOption((o) =>
					o
						.setName('role')
						.setDescription('Role (required for role-added and role-removed)'),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('condition')
				.setDescription('Add a condition')
				.addStringOption(nameOption)
				.addStringOption((o) =>
					o
						.setName('type')
						.setDescription('Condition type')
						.addChoices(...CONDITION_TYPES.map((t) => ({ name: t, value: t })))
						.setRequired(true),
				)
				.addChannelOption(channelOption)
				.addRoleOption(roleOption)
				.addStringOption((o) =>
					o
						.setName('text')
						.setDescription('Text to look for')
						.setMinLength(1)
						.setMaxLength(100),
				)
				.addStringOption(emojiOption),
		)
		.addSubcommand((s) =>
			s
				.setName('action')
				.setDescription('Add an action')
				.addStringOption(nameOption)
				.addStringOption((o) =>
					o
						.setName('type')
						.setDescription('Action type')
						.addChoices(...ACTION_TYPES.map((t) => ({ name: t, value: t })))
						.setRequired(true),
				)
				.addChannelOption((o) =>
					channelOption(o).addChannelTypes(
						ChannelType.GuildText,
						ChannelType.GuildAnnouncement,
						ChannelType.PublicThread,
						ChannelType.PrivateThread,
						ChannelType.GuildVoice,
					),
				)
				.addRoleOption(roleOption)
				.addStringOption((o) =>
					o
						.setName('text')
						.setDescription('Message ({user} and {server} work)')
						.setMinLength(1)
						.setMaxLength(2000),
				)
				.addStringOption(emojiOption)
				.addStringOption((o) =>
					o.setName('duration').setDescription('Timeout length, e.g. 10m'),
				),
		)
		.addSubcommand((s) =>
			s.setName('list').setDescription('List the automations'),
		)
		.addSubcommand((s) =>
			s
				.setName('enable')
				.setDescription('Enable an automation')
				.addStringOption(nameOption),
		)
		.addSubcommand((s) =>
			s
				.setName('disable')
				.setDescription('Disable an automation')
				.addStringOption(nameOption),
		)
		.addSubcommand((s) =>
			s
				.setName('delete')
				.setDescription('Delete an automation')
				.addStringOption(nameOption),
		),
	access: COMMAND_ACCESS.automation as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		if (!i.guildId) throw new UserError('This command only works in a server.');
		const guildId = i.guildId;
		const sub = i.options.getSubcommand();
		let embed: ReturnType<typeof successEmbed>;
		if (sub === 'list') {
			const rows = listAutomations(ctx.db, guildId);
			embed = infoEmbed(
				rows.length === 0
					? 'No automations yet.'
					: truncate(
							rows
								.map(
									(r) =>
										`**${r.name}** · ${r.trigger} · ${r.enabled ? '✅' : '⏸️'} · ${r.conditions.length} condition${r.conditions.length === 1 ? '' : 's'} · ${r.actions.length} action${r.actions.length === 1 ? '' : 's'}`,
								)
								.join('\n'),
							4000,
						),
			);
		} else {
			const name = i.options.getString('name', true);
			if (sub === 'create') {
				const trigger = i.options.getString('trigger', true) as Trigger;
				let triggerRoleId: string | null = null;
				if (trigger === 'role-added' || trigger === 'role-removed') {
					if (!i.options.getRole('role')) {
						throw new UserError('This trigger needs a role.');
					}
					triggerRoleId = i.options.getRole('role', true).id;
				}
				createAutomation(ctx.db, { guildId, name, trigger, triggerRoleId });
				embed = successEmbed(
					`Automation **${name}** created (disabled). Add conditions and actions, then use \`/automation enable\`.`,
				);
			} else if (sub === 'condition' || sub === 'action') {
				const row = getAutomation(ctx.db, guildId, name);
				if (!row) throw new UserError('Automation not found.');
				const type = i.options.getString('type', true);
				if (sub === 'condition') {
					const t = type as Condition['type'];
					if (!conditionAllowed(row.trigger, t)) {
						throw new UserError(
							"This condition doesn't fit this automation's trigger.",
						);
					}
					addCondition(
						ctx.db,
						guildId,
						name,
						conditionFrom(i, t as (typeof CONDITION_TYPES)[number]),
					);
					embed = successEmbed('Condition added.');
				} else {
					const t = type as Action['type'];
					if (!actionAllowed(row.trigger, t)) {
						throw new UserError(
							"This action doesn't fit this automation's trigger.",
						);
					}
					addAction(ctx.db, guildId, name, await actionFrom(i, t));
					embed = successEmbed('Action added.');
				}
			} else if (sub === 'enable' || sub === 'disable') {
				const row = getAutomation(ctx.db, guildId, name);
				if (!row) throw new UserError('Automation not found.');
				if (sub === 'enable' && row.actions.length === 0) {
					throw new UserError('Add at least one action first.');
				}
				setEnabled(ctx.db, guildId, name, sub === 'enable');
				if (
					sub === 'enable' &&
					(row.trigger === 'role-added' || row.trigger === 'role-removed')
				) {
					try {
						await i.guild?.members.fetch();
					} catch (err) {
						ctx.logger.warn({ err, guildId }, 'Member fetch failed');
					}
				}
				embed = successEmbed(`Automation **${name}** ${sub}d.`);
			} else {
				if (!deleteAutomation(ctx.db, guildId, name)) {
					throw new UserError('Automation not found.');
				}
				embed = successEmbed(`Automation **${name}** deleted.`);
			}
		}
		await i.reply({
			embeds: [embed],
			flags: MessageFlags.Ephemeral,
			allowedMentions: { parse: [] },
		});
	},
};
