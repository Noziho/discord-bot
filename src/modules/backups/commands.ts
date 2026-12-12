import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	type ChatInputCommandInteraction,
	EmbedBuilder,
	escapeMarkdown,
	type Guild,
	InteractionContextType,
	type MessageComponentInteraction,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder,
	time,
} from 'discord.js';
import { createCooldown } from '../../core/cooldown.js';
import { formatDuration } from '../../core/duration.js';
import { COLORS, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type {
	BotContext,
	ComponentHandler,
	SlashCommand,
} from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { truncate } from '../../core/text.js';
import {
	busyGuilds,
	createBackup,
	guildBackupDir,
	removeUnusedAssets,
} from './capture.js';
import { restoreBackup } from './restore.js';
import {
	type BackupData,
	backupSummary,
	loadReportText,
	parseBackupData,
} from './rules.js';
import {
	type BackupRow,
	deleteBackup,
	getBackup,
	getBackupConfig,
	listBackupSummaries,
	MAX_BACKUPS,
	setBackupConfig,
} from './store.js';

const FIELD_LIMIT = 1024;

// Stops an admin from pushing the 30 good backups out with manual ones.
const manualCooldown = createCooldown(10 * 60_000);

function requireGuild(i: { guild: Guild | null }): Guild {
	if (!i.guild) throw new UserError('This command only works in a server.');
	return i.guild;
}

function requireOwner(i: { user: { id: string } }, guild: Guild): void {
	if (guild.ownerId !== i.user.id) {
		throw new UserError('Only the server owner can do this.');
	}
}

function reply(i: ChatInputCommandInteraction, description: string) {
	const payload = {
		embeds: [successEmbed(description)],
		allowedMentions: { parse: [] },
	};
	return i.deferred
		? i.editReply(payload)
		: i.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

const kind = (row: { auto: boolean }) => (row.auto ? 'auto' : 'manual');

function requireBackup(guild: Guild, ctx: BotContext, id: number): BackupRow {
	const row = getBackup(ctx.db, guild.id, id);
	if (!row) throw new UserError('Backup not found.');
	return row;
}

async function list(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
) {
	const rows = listBackupSummaries(ctx.db, guild.id);
	if (rows.length === 0) {
		await reply(i, 'No backup yet. Create one with /backup create.');
		return;
	}
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(`Backups (${rows.length}/${MAX_BACKUPS})`)
		.setDescription(
			truncate(
				rows
					.map(
						(r) =>
							`#${r.id} · ${time(r.createdAt, 'f')} · ${kind(r)} · ${backupSummary(r)}`,
					)
					.join('\n'),
				4096,
			),
		);
	await i.reply({
		embeds: [embed],
		allowedMentions: { parse: [] },
		flags: MessageFlags.Ephemeral,
	});
}

function structureFields(data: BackupData) {
	const roles = data.roles
		.filter((r) => !r.everyone)
		.sort((a, b) => b.position - a.position)
		.map((r) => r.name)
		.join(', ');
	const byPosition = (a: { position: number }, b: { position: number }) =>
		a.position - b.position;
	const categories = data.channels
		.filter((c) => c.type === ChannelType.GuildCategory)
		.sort(byPosition)
		.map((cat) => {
			const children = data.channels
				.filter((c) => c.parentId === cat.id)
				.sort(byPosition)
				.map((c) => c.name);
			return `**${escapeMarkdown(cat.name)}**: ${children.join(', ') || '-'}`;
		})
		.join('\n');
	const loose = data.channels
		.filter((c) => c.type !== ChannelType.GuildCategory && !c.parentId)
		.sort(byPosition)
		.map((c) => c.name)
		.join(', ');
	const fields = [
		{ name: 'Roles', value: roles || '-' },
		{ name: 'Categories', value: categories || '-' },
	];
	if (loose) fields.push({ name: 'Channels without category', value: loose });
	return fields.map((f) => ({
		name: f.name,
		value: truncate(f.value, FIELD_LIMIT),
	}));
}

async function info(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
) {
	const row = requireBackup(guild, ctx, i.options.getInteger('id', true));
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle(`Backup #${row.id}`)
		.setDescription(
			`${time(row.createdAt, 'f')} · ${kind(row)}\n${backupSummary(row)}`,
		)
		.addFields(structureFields(parseBackupData(row.data)));
	await i.reply({
		embeds: [embed],
		allowedMentions: { parse: [] },
		flags: MessageFlags.Ephemeral,
	});
}

const CONFIRM_TTL_MS = 60_000;

export const isExpired = (createdTimestamp: number, now: number) =>
	now - createdTimestamp > CONFIRM_TTL_MS;

async function requireBotAdmin(guild: Guild) {
	const me = guild.members.me ?? (await guild.members.fetchMe());
	if (!me.permissions.has(PermissionFlagsBits.Administrator)) {
		throw new UserError(
			'I need the Administrator permission to load a backup.',
		);
	}
}
const BUSY_MESSAGE =
	'A backup is already running on this server. Try again in a few minutes.';

async function load(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
) {
	const id = i.options.getInteger('id', true);
	const row = requireBackup(guild, ctx, id);
	parseBackupData(row.data); // fail early on a damaged backup
	await requireBotAdmin(guild);
	const embed = new EmbedBuilder()
		.setColor(COLORS.warning)
		.setTitle(`Load backup #${id}?`)
		.setDescription(
			`This deletes every channel and every role the bot can manage, then rebuilds the server from the backup (${backupSummary(row)}). Messages in deleted channels are lost. Members lose the deleted roles, and other modules' settings that pointed to deleted channels or roles must be set again. This cannot be undone.`,
		);
	const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId(`backup:load:${id}`)
			.setLabel('Load backup')
			.setStyle(ButtonStyle.Danger),
		new ButtonBuilder()
			.setCustomId(`backup:cancel:${id}`)
			.setLabel('Cancel')
			.setStyle(ButtonStyle.Secondary),
	);
	await i.reply({
		embeds: [embed],
		components: [buttons],
		allowedMentions: { parse: [] },
		flags: MessageFlags.Ephemeral,
	});
}

async function runLoad(
	ctx: BotContext,
	guild: Guild,
	id: number,
	data: BackupData,
) {
	try {
		const result = await restoreBackup(
			ctx,
			guild,
			data,
			guildBackupDir(guild.id),
		);
		const report = loadReportText(id, guild.name, result);
		try {
			const owner = await guild.fetchOwner();
			await owner.send({ content: report, allowedMentions: { parse: [] } });
		} catch (err) {
			ctx.logger.warn(
				{ err, guildId: guild.id, report },
				'Could not send the backup load report',
			);
		}
	} catch (err) {
		ctx.logger.warn({ err, guildId: guild.id }, 'Backup load failed');
	} finally {
		busyGuilds.delete(guild.id);
	}
}

export const backupComponents: ComponentHandler = {
	prefix: 'backup',
	async execute(i: MessageComponentInteraction, ctx) {
		const [, action, rawId] = i.customId.split(':');
		const id = Number(rawId);
		const guild = i.guild;
		if (!i.isButton() || !guild || !Number.isInteger(id)) {
			await i.reply({
				content: 'This button is no longer valid.',
				flags: MessageFlags.Ephemeral,
			});
			return;
		}
		if (action === 'cancel') {
			await i.update({ content: 'Cancelled.', embeds: [], components: [] });
			return;
		}
		if (action !== 'load') {
			await i.reply({
				content: 'This button is no longer valid.',
				flags: MessageFlags.Ephemeral,
			});
			return;
		}
		if (isExpired(i.message.createdTimestamp, Date.now())) {
			await i.update({
				content: 'This confirmation expired. Run /backup load again.',
				embeds: [],
				components: [],
			});
			return;
		}
		requireOwner(i, guild);
		await requireBotAdmin(guild);
		if (busyGuilds.has(guild.id)) throw new UserError(BUSY_MESSAGE);
		const row = requireBackup(guild, ctx, id);
		const data = parseBackupData(row.data);
		busyGuilds.add(guild.id);
		try {
			await i.update({
				content: `Loading backup #${id}… The result will be sent to you by DM.`,
				embeds: [],
				components: [],
			});
		} catch (err) {
			busyGuilds.delete(guild.id);
			throw err;
		}
		// Not awaited: the load outlives the interaction and the scheduler's 60 s limit.
		void runLoad(ctx, guild, id, data);
	},
};

async function schedule(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
) {
	const hours = i.options.getInteger('hours', true);
	const { taskId } = getBackupConfig(ctx.db, guild.id);
	if (taskId !== null) ctx.scheduler.cancel(taskId);
	const newTaskId =
		hours > 0
			? ctx.scheduler.schedule(
					'backup:auto',
					guild.id,
					new Date(Date.now() + hours * 3_600_000),
					{},
				)
			: null;
	setBackupConfig(ctx.db, guild.id, {
		intervalHours: hours,
		taskId: newTaskId,
	});
	await reply(
		i,
		hours > 0
			? `Automatic backups every ${hours} hour(s).`
			: 'Automatic backups disabled.',
	);
}

export const backupCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('backup')
		.setDescription('Back up the server structure')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s.setName('create').setDescription('Create a backup now'),
		)
		.addSubcommand((s) =>
			s.setName('list').setDescription('List the backups of this server'),
		)
		.addSubcommand((s) =>
			s
				.setName('info')
				.setDescription('Show what a backup contains')
				.addIntegerOption((o) =>
					o.setName('id').setDescription('Backup number').setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('load')
				.setDescription('Rebuild the server from a backup (server owner only)')
				.addIntegerOption((o) =>
					o.setName('id').setDescription('Backup number').setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('delete')
				.setDescription('Delete a backup (server owner only)')
				.addIntegerOption((o) =>
					o.setName('id').setDescription('Backup number').setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('schedule')
				.setDescription('Set the automatic backup interval (server owner only)')
				.addIntegerOption((o) =>
					o
						.setName('hours')
						.setDescription('Hours between backups (0 = off)')
						.setRequired(true)
						.setMinValue(0)
						.setMaxValue(168),
				),
		),
	access: COMMAND_ACCESS.backup as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		switch (i.options.getSubcommand()) {
			case 'create': {
				const wait = manualCooldown.check(guild.id);
				if (!wait.ok) {
					throw new UserError(
						`A manual backup was made recently. Try again in ${formatDuration(Math.ceil(wait.retryAfterMs / 1000))}.`,
					);
				}
				await i.deferReply({ flags: MessageFlags.Ephemeral });
				const row = await createBackup(ctx, guild, false);
				manualCooldown.tryConsume(guild.id);
				await reply(i, `Backup #${row.id} created: ${backupSummary(row)}.`);
				return;
			}
			case 'list':
				return list(i, ctx, guild);
			case 'info':
				return info(i, ctx, guild);
			case 'load':
				requireOwner(i, guild);
				return load(i, ctx, guild);
			case 'delete': {
				requireOwner(i, guild);
				if (busyGuilds.has(guild.id)) throw new UserError(BUSY_MESSAGE);
				const id = i.options.getInteger('id', true);
				const row = deleteBackup(ctx.db, guild.id, id);
				if (!row) throw new UserError('Backup not found.');
				await removeUnusedAssets(ctx, guild.id, [row]);
				await reply(i, `Backup #${id} deleted.`);
				return;
			}
			case 'schedule':
				requireOwner(i, guild);
				return schedule(i, ctx, guild);
		}
	},
};
