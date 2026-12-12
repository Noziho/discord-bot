import {
	ChannelType,
	type ChatInputCommandInteraction,
	EmbedBuilder,
	type Guild,
	InteractionContextType,
	MessageFlags,
	SlashCommandBuilder,
	time,
} from 'discord.js';
import { COLORS, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext, SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { truncate } from '../../core/text.js';
import { createBackup, removeUnusedAssets } from './capture.js';
import { type BackupData, backupSummary, parseBackupData } from './rules.js';
import {
	type BackupRow,
	deleteBackup,
	getBackup,
	getBackupConfig,
	listBackups,
	MAX_BACKUPS,
	setBackupConfig,
} from './store.js';

const FIELD_LIMIT = 1024;

function requireGuild(i: { guild: Guild | null }): Guild {
	if (!i.guild) throw new UserError('This command only works in a server.');
	return i.guild;
}

function requireOwner(i: ChatInputCommandInteraction, guild: Guild): void {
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

const kind = (row: BackupRow) => (row.auto ? 'auto' : 'manual');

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
	const rows = listBackups(ctx.db, guild.id);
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
			return `**${cat.name}**: ${children.join(', ') || '-'}`;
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
				await i.deferReply({ flags: MessageFlags.Ephemeral });
				const row = await createBackup(ctx, guild, false);
				await reply(i, `Backup #${row.id} created: ${backupSummary(row)}.`);
				return;
			}
			case 'list':
				return list(i, ctx, guild);
			case 'info':
				return info(i, ctx, guild);
			case 'delete': {
				requireOwner(i, guild);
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
