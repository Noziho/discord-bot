import {
	ChannelType,
	type ChatInputCommandInteraction,
	EmbedBuilder,
	type Guild,
	type GuildBasedChannel,
	type GuildTextBasedChannel,
	InteractionContextType,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder,
} from 'discord.js';
import { mapApiError } from '../../core/api-errors.js';
import { COLORS, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext, SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { checkRoleForSetup } from '../../core/role-setup.js';
import { truncate } from '../../core/text.js';
import {
	applicationPanel,
	MAX_QUESTIONS,
	NAME_MAX,
	QUESTION_MAX,
} from './rules.js';
import {
	addApplication,
	addQuestion,
	findApplication,
	listApplications,
	removeApplication,
	removeQuestion,
	updateApplication,
} from './store.js';

const CANNOT_SEND = "I can't send messages in that channel.";
const UNKNOWN_APPLICATION = 'No application with that name.';
const PANEL_DESCRIPTION_MAX = 1000;

function requireGuild(i: { guild: Guild | null }): Guild {
	if (!i.guild) throw new UserError('This command only works in a server.');
	return i.guild;
}

async function getTextChannel(
	guild: Guild,
	channelId: string,
): Promise<GuildTextBasedChannel> {
	let channel: GuildBasedChannel | null;
	try {
		channel = await guild.channels.fetch(channelId);
	} catch (err) {
		return mapApiError(err);
	}
	if (!channel?.isTextBased()) throw new UserError('Channel not found.');
	return channel as GuildTextBasedChannel;
}

async function assertBotCanSend(
	guild: Guild,
	channel: GuildTextBasedChannel,
): Promise<void> {
	const me = guild.members.me ?? (await guild.members.fetchMe());
	const perms = channel.permissionsFor(me);
	const flags = [
		PermissionFlagsBits.ViewChannel,
		PermissionFlagsBits.SendMessages,
		PermissionFlagsBits.EmbedLinks,
	];
	if (!perms || !flags.every((f) => perms.has(f))) {
		throw new UserError(CANNOT_SEND);
	}
}

async function pickChannel(
	i: ChatInputCommandInteraction,
	guild: Guild,
	required: boolean,
): Promise<GuildTextBasedChannel | null> {
	const picked = i.options.getChannel('channel', required, [
		ChannelType.GuildText,
		ChannelType.GuildAnnouncement,
	]);
	if (!picked) return null;
	const channel = await getTextChannel(guild, picked.id);
	await assertBotCanSend(guild, channel);
	return channel;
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

function requireApplication(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
) {
	const found = findApplication(
		ctx.db,
		guild.id,
		i.options.getString('application', true),
	);
	if (!found) throw new UserError(UNKNOWN_APPLICATION);
	return found;
}

function numbered(questions: string[]): string {
	return questions.length === 0
		? 'No questions yet.'
		: questions
				.map((q, n) => `${n + 1}. ${truncate(q, QUESTION_MAX)}`)
				.join('\n');
}

async function create(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const name = i.options.getString('name', true);
	const channel = await pickChannel(i, guild, true);
	const role = i.options.getRole('role')
		? await checkRoleForSetup(i, guild)
		: null;
	const created = addApplication(ctx.db, {
		guildId: guild.id,
		name,
		channelId: (channel as GuildTextBasedChannel).id,
		roleId: role?.id ?? null,
	});
	await reply(
		i,
		`Application **${truncate(created.name, 50)}** created. Add questions with /application question add.`,
	);
}

async function edit(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const current = requireApplication(i, ctx, guild);
	const hasRole = i.options.getRole('role') !== null;
	const removeRole = i.options.getBoolean('remove_role') === true;
	if (hasRole && removeRole) {
		throw new UserError('Pick a role or remove it, not both.');
	}
	const name = i.options.getString('name');
	const channel = await pickChannel(i, guild, false);
	const patch: Parameters<typeof updateApplication>[3] = {};
	if (name !== null) patch.name = name;
	if (channel) patch.channelId = channel.id;
	if (hasRole) patch.roleId = (await checkRoleForSetup(i, guild)).id;
	else if (removeRole) patch.roleId = null;
	if (Object.keys(patch).length === 0)
		throw new UserError('Nothing to change.');
	const updated = updateApplication(ctx.db, guild.id, current.id, patch);
	await reply(i, `Application **${truncate(updated.name, 50)}** updated.`);
}

async function questionAdd(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const current = requireApplication(i, ctx, guild);
	const questions = addQuestion(
		ctx.db,
		guild.id,
		current.id,
		i.options.getString('question', true),
	);
	await reply(i, `Question added.\n${numbered(questions)}`);
}

async function questionRemove(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const current = requireApplication(i, ctx, guild);
	const questions = removeQuestion(
		ctx.db,
		guild.id,
		current.id,
		i.options.getInteger('number', true),
	);
	await reply(i, `Question removed.\n${numbered(questions)}`);
}

async function panel(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const current = requireApplication(i, ctx, guild);
	if (current.questions.length === 0) {
		throw new UserError(
			'Add at least one question first with /application question add.',
		);
	}
	const channel = (await pickChannel(i, guild, true)) as GuildTextBasedChannel;
	const description = i.options.getString('description');
	await i.deferReply({ flags: MessageFlags.Ephemeral });
	try {
		await channel.send({
			...applicationPanel(current, description),
			allowedMentions: { parse: [] },
		});
	} catch (err) {
		return mapApiError(err);
	}
	await reply(i, `Application panel posted in <#${channel.id}>.`);
}

async function view(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const current = requireApplication(i, ctx, guild);
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(truncate(current.name, 256))
		.addFields(
			{ name: 'Answers channel', value: `<#${current.channelId}>` },
			{
				name: 'Role',
				value: current.roleId ? `<@&${current.roleId}>` : 'none',
			},
			{ name: 'Questions', value: numbered(current.questions) },
		);
	await i.reply({
		embeds: [embed],
		flags: MessageFlags.Ephemeral,
		allowedMentions: { parse: [] },
	});
}

async function list(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const apps = listApplications(ctx.db, guild.id);
	if (apps.length === 0) {
		await reply(i, 'No applications yet.');
		return;
	}
	const lines = apps.map((a) => {
		const n = a.questions.length;
		return `${truncate(a.name, 50)} — ${n} ${n === 1 ? 'question' : 'questions'} — <#${a.channelId}>`;
	});
	await reply(i, truncate(lines.join('\n'), 4000));
}

async function remove(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const current = requireApplication(i, ctx, guild);
	removeApplication(ctx.db, guild.id, current.id);
	await reply(
		i,
		`Application **${truncate(current.name, 50)}** deleted. Panels already posted no longer work; you can delete those messages.`,
	);
}

export const applicationCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('application')
		.setDescription('Configure staff applications')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s
				.setName('create')
				.setDescription('Create an application')
				.addStringOption((o) =>
					o
						.setName('name')
						.setDescription('Application name')
						.setMinLength(1)
						.setMaxLength(NAME_MAX)
						.setRequired(true),
				)
				.addChannelOption((o) =>
					o
						.setName('channel')
						.setDescription('Where submissions are posted for review')
						.addChannelTypes(
							ChannelType.GuildText,
							ChannelType.GuildAnnouncement,
						)
						.setRequired(true),
				)
				.addRoleOption((o) =>
					o.setName('role').setDescription('Role given to accepted applicants'),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('edit')
				.setDescription('Edit an application')
				.addStringOption((o) =>
					o
						.setName('application')
						.setDescription('Name of the application')
						.setRequired(true),
				)
				.addStringOption((o) =>
					o
						.setName('name')
						.setDescription('New name')
						.setMinLength(1)
						.setMaxLength(NAME_MAX),
				)
				.addChannelOption((o) =>
					o
						.setName('channel')
						.setDescription('New channel for submissions')
						.addChannelTypes(
							ChannelType.GuildText,
							ChannelType.GuildAnnouncement,
						),
				)
				.addRoleOption((o) =>
					o.setName('role').setDescription('New role given when accepted'),
				)
				.addBooleanOption((o) =>
					o
						.setName('remove_role')
						.setDescription('Stop giving a role when accepted'),
				),
		)
		.addSubcommandGroup((g) =>
			g
				.setName('question')
				.setDescription('Application questions')
				.addSubcommand((s) =>
					s
						.setName('add')
						.setDescription('Add a question')
						.addStringOption((o) =>
							o
								.setName('application')
								.setDescription('Name of the application')
								.setRequired(true),
						)
						.addStringOption((o) =>
							o
								.setName('question')
								.setDescription(
									`The question (up to ${MAX_QUESTIONS} per application)`,
								)
								.setMinLength(1)
								.setMaxLength(QUESTION_MAX)
								.setRequired(true),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('remove')
						.setDescription('Remove a question')
						.addStringOption((o) =>
							o
								.setName('application')
								.setDescription('Name of the application')
								.setRequired(true),
						)
						.addIntegerOption((o) =>
							o
								.setName('number')
								.setDescription('Question number')
								.setMinValue(1)
								.setMaxValue(MAX_QUESTIONS)
								.setRequired(true),
						),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('panel')
				.setDescription('Post the application panel')
				.addStringOption((o) =>
					o
						.setName('application')
						.setDescription('Name of the application')
						.setRequired(true),
				)
				.addChannelOption((o) =>
					o
						.setName('channel')
						.setDescription('Where to post the panel')
						.addChannelTypes(
							ChannelType.GuildText,
							ChannelType.GuildAnnouncement,
						)
						.setRequired(true),
				)
				.addStringOption((o) =>
					o
						.setName('description')
						.setDescription('Panel text')
						.setMinLength(1)
						.setMaxLength(PANEL_DESCRIPTION_MAX),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('view')
				.setDescription('Show an application')
				.addStringOption((o) =>
					o
						.setName('application')
						.setDescription('Name of the application')
						.setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s.setName('list').setDescription('List the applications'),
		)
		.addSubcommand((s) =>
			s
				.setName('delete')
				.setDescription('Delete an application')
				.addStringOption((o) =>
					o
						.setName('application')
						.setDescription('Name of the application')
						.setRequired(true),
				),
		),
	access: COMMAND_ACCESS.application as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		const group = i.options.getSubcommandGroup(false);
		const sub = i.options.getSubcommand();
		if (group === 'question') {
			if (sub === 'add') await questionAdd(i, ctx, guild);
			else if (sub === 'remove') await questionRemove(i, ctx, guild);
		} else if (sub === 'create') await create(i, ctx, guild);
		else if (sub === 'edit') await edit(i, ctx, guild);
		else if (sub === 'panel') await panel(i, ctx, guild);
		else if (sub === 'view') await view(i, ctx, guild);
		else if (sub === 'list') await list(i, ctx, guild);
		else if (sub === 'delete') await remove(i, ctx, guild);
	},
};
