import {
	ChannelType,
	type ChatInputCommandInteraction,
	EmbedBuilder,
	type Guild,
	InteractionContextType,
	MessageFlags,
	SlashCommandBuilder,
	type SlashCommandSubcommandBuilder,
} from 'discord.js';
import {
	formatDuration,
	MAX_TIMEOUT_SECONDS,
	parseDuration,
} from '../../core/duration.js';
import { COLORS, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { truncate } from '../../core/text.js';
import {
	BUILTIN_ALLOWED_DOMAINS,
	FILTER_LABELS,
	normalizeDomain,
	parseWordList,
} from './rules.js';
import {
	type AutomodAction,
	type AutomodFilter,
	addDomain,
	addExemption,
	addWords,
	FILTERS,
	getSettings,
	removeDomain,
	removeExemption,
	removeWord,
	setAction,
	setEnabled,
} from './store.js';

const EXEMPT_CHANNEL_TYPES = [
	ChannelType.GuildText,
	ChannelType.GuildAnnouncement,
	ChannelType.GuildVoice,
	ChannelType.GuildStageVoice,
	ChannelType.GuildForum,
	ChannelType.GuildMedia,
	ChannelType.GuildCategory,
] as const;

const MIN_TIMEOUT_SECONDS = 60;
const FIELD_LIMIT = 1024;
const LIST_LIMIT = 4000;

function requireGuild(i: { guild: Guild | null }): Guild {
	if (!i.guild) throw new UserError('This command only works in a server.');
	return i.guild;
}

async function replyWith(
	i: ChatInputCommandInteraction,
	embed: EmbedBuilder,
): Promise<void> {
	await i.reply({
		embeds: [embed],
		allowedMentions: { parse: [] },
		flags: MessageFlags.Ephemeral,
	});
}

const reply = (i: ChatInputCommandInteraction, description: string) =>
	replyWith(i, successEmbed(description));

const filterOption = (s: SlashCommandSubcommandBuilder) =>
	s.addStringOption((o) =>
		o
			.setName('filter')
			.setDescription('The filter')
			.setRequired(true)
			.addChoices(
				...FILTERS.map((f) => ({ name: FILTER_LABELS[f], value: f })),
			),
	);

const pickTarget = (s: SlashCommandSubcommandBuilder) =>
	s
		.addRoleOption((o) => o.setName('role').setDescription('The role'))
		.addChannelOption((o) =>
			o
				.setName('channel')
				.setDescription('The channel or category')
				.addChannelTypes(...EXEMPT_CHANNEL_TYPES),
		);

async function setAutomodAction(
	i: ChatInputCommandInteraction,
	guild: Guild,
	db: Parameters<typeof getSettings>[0],
): Promise<void> {
	const filter = i.options.getString('filter', true) as AutomodFilter;
	const action = i.options.getString('action', true) as AutomodAction;
	const rawDuration = i.options.getString('duration');
	if (rawDuration !== null && action !== 'timeout') {
		throw new UserError('A duration only applies to the timeout action.');
	}
	let seconds: number | undefined;
	if (rawDuration !== null) {
		seconds = parseDuration(rawDuration) ?? undefined;
		if (seconds === undefined) {
			throw new UserError('Use a duration like 10m, 1h or 1d.');
		}
		if (seconds < MIN_TIMEOUT_SECONDS || seconds > MAX_TIMEOUT_SECONDS) {
			throw new UserError('A timeout lasts between 1 minute and 28 days.');
		}
	}
	setAction(db, guild.id, filter, action, seconds);
	const label = actionLabel(
		action,
		seconds ?? getSettings(db, guild.id).rules[filter].timeoutSeconds,
	);
	await reply(i, `**${FILTER_LABELS[filter]}**: ${label}.`);
}

function actionLabel(action: string, timeoutSeconds: number): string {
	return action === 'delete'
		? 'Delete'
		: action === 'warn'
			? 'Delete + warn'
			: `Delete + timeout (${formatDuration(timeoutSeconds)})`;
}

async function exempt(
	i: ChatInputCommandInteraction,
	guild: Guild,
	db: Parameters<typeof getSettings>[0],
	add: boolean,
): Promise<void> {
	const role = i.options.getRole('role');
	const channel = i.options.getChannel('channel', false, [
		...EXEMPT_CHANNEL_TYPES,
	]);
	if ((role === null) === (channel === null)) {
		throw new UserError('Pick a role or a channel.');
	}
	if (role?.id === guild.id) {
		throw new UserError('Pick a real role, not @everyone.');
	}
	const kind = role ? 'role' : 'channel';
	const id = (role ?? channel)?.id as string;
	const mention = role ? `<@&${id}>` : `<#${id}>`;
	if (add) {
		const changed = addExemption(db, guild.id, kind, id);
		await reply(
			i,
			`${mention} ${changed ? 'is now exempt.' : 'is already exempt.'}`,
		);
	} else {
		const changed = removeExemption(db, guild.id, kind, id);
		await reply(
			i,
			`${mention} ${changed ? 'is no longer exempt.' : 'was not exempt.'}`,
		);
	}
}

function view(
	i: ChatInputCommandInteraction,
	guild: Guild,
	db: Parameters<typeof getSettings>[0],
) {
	const s = getSettings(db, guild.id);
	const lines = FILTERS.map((f) => {
		const r = s.rules[f];
		return `${r.enabled ? '✅' : '❌'} ${FILTER_LABELS[f]} — ${actionLabel(r.action, r.timeoutSeconds)}`;
	});
	const list = (items: string[]) =>
		items.length === 0 ? 'None' : truncate(items.join(', '), FIELD_LIMIT);
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle('AutoMod')
		.setDescription(lines.join('\n'))
		.addFields(
			{ name: 'Banned words', value: String(s.words.length), inline: true },
			{
				name: 'Allowed domains',
				value: list([...BUILTIN_ALLOWED_DOMAINS, ...s.allowedDomains]),
			},
			{
				name: 'Exempt roles',
				value: list(s.exemptRoleIds.map((id) => `<@&${id}>`)),
			},
			{
				name: 'Exempt channels',
				value: list(s.exemptChannelIds.map((id) => `<#${id}>`)),
			},
		)
		.setFooter({ text: 'Staff (bot moderators and admins) is always exempt.' });
	return replyWith(i, embed);
}

// Whole words only: cutting inside ||...|| would break the spoiler.
function spoilerList(words: string[]): string {
	let out = '';
	for (const w of words) {
		const next = `${out}${out ? ', ' : ''}||${w}||`;
		if (next.length > LIST_LIMIT - 2) return `${out} …`;
		out = next;
	}
	return out;
}

export const automodCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('automod')
		.setDescription('Configure AutoMod')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			filterOption(s.setName('enable').setDescription('Enable a filter')),
		)
		.addSubcommand((s) =>
			filterOption(s.setName('disable').setDescription('Disable a filter')),
		)
		.addSubcommand((s) =>
			filterOption(s.setName('action').setDescription('Set what a filter does'))
				.addStringOption((o) =>
					o
						.setName('action')
						.setDescription('The action')
						.setRequired(true)
						.addChoices(
							{ name: 'Delete', value: 'delete' },
							{ name: 'Delete + warn', value: 'warn' },
							{ name: 'Delete + timeout', value: 'timeout' },
						),
				)
				.addStringOption((o) =>
					o
						.setName('duration')
						.setDescription('Timeout length, e.g. 10m, 1h, 1d (timeout only)'),
				),
		)
		.addSubcommandGroup((g) =>
			g
				.setName('exempt')
				.setDescription('Roles and channels AutoMod ignores')
				.addSubcommand((s) =>
					pickTarget(
						s.setName('add').setDescription('Exempt a role or channel'),
					),
				)
				.addSubcommand((s) =>
					pickTarget(s.setName('remove').setDescription('Remove an exemption')),
				),
		)
		.addSubcommandGroup((g) =>
			g
				.setName('words')
				.setDescription('Banned words')
				.addSubcommand((s) =>
					s
						.setName('add')
						.setDescription('Ban words')
						.addStringOption((o) =>
							o
								.setName('words')
								.setDescription('Words separated by commas')
								.setRequired(true)
								.setMaxLength(1000),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('remove')
						.setDescription('Unban a word')
						.addStringOption((o) =>
							o.setName('word').setDescription('The word').setRequired(true),
						),
				)
				.addSubcommand((s) =>
					s.setName('list').setDescription('Show the banned words'),
				),
		)
		.addSubcommandGroup((g) =>
			g
				.setName('links')
				.setDescription('Allowed link domains')
				.addSubcommand((s) =>
					s
						.setName('allow')
						.setDescription('Allow a domain')
						.addStringOption((o) =>
							o
								.setName('domain')
								.setDescription('e.g. youtube.com')
								.setRequired(true),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('remove')
						.setDescription('Stop allowing a domain')
						.addStringOption((o) =>
							o
								.setName('domain')
								.setDescription('e.g. youtube.com')
								.setRequired(true),
						),
				)
				.addSubcommand((s) =>
					s.setName('list').setDescription('Show the allowed domains'),
				),
		)
		.addSubcommand((s) =>
			s.setName('view').setDescription('Show the AutoMod settings'),
		),
	access: COMMAND_ACCESS.automod as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		const db = ctx.db;
		const group = i.options.getSubcommandGroup(false);
		const sub = i.options.getSubcommand();
		if (group === 'exempt') {
			await exempt(i, guild, db, sub === 'add');
		} else if (group === 'words') {
			if (sub === 'add') {
				const words = parseWordList(i.options.getString('words', true));
				const { added, total } = addWords(db, guild.id, words);
				await reply(
					i,
					added.length === 0
						? 'Those words were already banned.'
						: `Added ${added.length} word(s). Total: ${total}.`,
				);
			} else if (sub === 'remove') {
				const word = i.options.getString('word', true).trim().toLowerCase();
				await reply(
					i,
					removeWord(db, guild.id, word)
						? `Removed **${word}**.`
						: 'That word is not banned.',
				);
			} else {
				const { words } = getSettings(db, guild.id);
				await reply(
					i,
					words.length === 0 ? 'No banned words.' : spoilerList(words),
				);
			}
		} else if (group === 'links') {
			if (sub === 'list') {
				const { allowedDomains } = getSettings(db, guild.id);
				await reply(
					i,
					allowedDomains.length === 0
						? 'No allowed domains.'
						: truncate(allowedDomains.join(', '), LIST_LIMIT),
				);
				return;
			}
			const domain = normalizeDomain(i.options.getString('domain', true));
			if (domain === null) throw new UserError('That is not a valid domain.');
			if (sub === 'allow') {
				await reply(
					i,
					addDomain(db, guild.id, domain)
						? `**${domain}** is now allowed.`
						: `**${domain}** is already allowed.`,
				);
			} else {
				await reply(
					i,
					removeDomain(db, guild.id, domain)
						? `**${domain}** is no longer allowed.`
						: `**${domain}** was not allowed.`,
				);
			}
		} else if (sub === 'enable' || sub === 'disable') {
			const filter = i.options.getString('filter', true) as AutomodFilter;
			setEnabled(db, guild.id, filter, sub === 'enable');
			await reply(
				i,
				`AutoMod filter **${FILTER_LABELS[filter]}** ${sub === 'enable' ? 'enabled' : 'disabled'}.`,
			);
		} else if (sub === 'action') {
			await setAutomodAction(i, guild, db);
		} else {
			await view(i, guild, db);
		}
	},
};
