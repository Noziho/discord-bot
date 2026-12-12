import {
	ChannelType,
	type ChatInputCommandInteraction,
	type Guild,
	type GuildBasedChannel,
	type GuildTextBasedChannel,
	InteractionContextType,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder,
} from 'discord.js';
import { apiCode, mapApiError } from '../../core/api-errors.js';
import { successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { BotContext, SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { truncate } from '../../core/text.js';
import {
	giveawayMessage,
	MAX_LEVEL,
	MAX_WINNERS,
	PRIZE_MAX,
	parseGiveawayDuration,
} from './rules.js';
import {
	attachGiveaway,
	createGiveaway,
	deleteGiveaway,
	entryCount,
	listOpen,
} from './store.js';

const CANNOT_SEND = "I can't send messages in that channel.";

function requireGuild(i: { guild: Guild | null }): Guild {
	if (!i.guild) throw new UserError('This command only works in a server.');
	return i.guild;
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

async function pickChannel(
	i: ChatInputCommandInteraction,
	guild: Guild,
): Promise<GuildTextBasedChannel> {
	const picked = i.options.getChannel('channel', false, [
		ChannelType.GuildText,
		ChannelType.GuildAnnouncement,
	]);
	const id = picked?.id ?? i.channelId;
	let channel: GuildBasedChannel | null;
	try {
		channel = await guild.channels.fetch(id);
	} catch (err) {
		if (apiCode(err) === 10003) throw new UserError('Channel not found.');
		return mapApiError(err);
	}
	if (!channel) throw new UserError('Channel not found.');
	if (
		channel.type !== ChannelType.GuildText &&
		channel.type !== ChannelType.GuildAnnouncement
	) {
		throw new UserError('Pick a text or announcement channel.');
	}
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
	return channel as GuildTextBasedChannel;
}

async function start(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const prize = i.options.getString('prize', true).trim();
	if (prize.length === 0) throw new UserError('The prize cannot be empty.');
	const seconds = parseGiveawayDuration(i.options.getString('duration', true));
	const winnerCount = i.options.getInteger('winners') ?? 1;
	const requiredLevel = i.options.getInteger('required_level');
	const role = i.options.getRole('required_role');
	if (role && role.id === guild.id) {
		throw new UserError('Pick a real role, not @everyone.');
	}
	const channel = await pickChannel(i, guild);

	const endsAt = new Date(Date.now() + seconds * 1000);
	const g = createGiveaway(ctx.db, {
		guildId: guild.id,
		channelId: channel.id,
		hostId: i.user.id,
		prize,
		winnerCount,
		endsAt,
		requiredRoleId: role?.id ?? null,
		requiredLevel,
	});

	let taskId: number | null = null;
	let posted: Awaited<ReturnType<typeof channel.send>> | null = null;
	try {
		await i.deferReply({ flags: MessageFlags.Ephemeral });
		posted = await channel.send({
			...giveawayMessage(g, 0),
			allowedMentions: { parse: [] },
		});
		taskId = ctx.scheduler.schedule('giveaway:end', guild.id, endsAt, {
			giveawayId: g.id,
		});
		attachGiveaway(ctx.db, g.id, posted.id, taskId);
	} catch (err) {
		const warn = (step: string) => (e: unknown) =>
			ctx.logger.warn(
				{ err: e, giveawayId: g.id },
				`giveaway cleanup: ${step}`,
			);
		if (taskId !== null) {
			try {
				ctx.scheduler.cancel(taskId);
			} catch (e) {
				warn('cancel task')(e);
			}
		}
		try {
			deleteGiveaway(ctx.db, g.id);
		} catch (e) {
			warn('delete giveaway')(e);
		}
		if (posted) await posted.delete().catch(warn('delete message'));
		return mapApiError(err);
	}
	await reply(i, `Giveaway #${g.id} started in <#${channel.id}>.`);
}

async function list(
	i: ChatInputCommandInteraction,
	ctx: BotContext,
	guild: Guild,
): Promise<void> {
	const open = listOpen(ctx.db, guild.id);
	if (open.length === 0) {
		await reply(i, 'No giveaways running.');
		return;
	}
	const lines = open.map((g) => {
		const ts = Math.floor(g.endsAt.getTime() / 1000);
		const n = entryCount(ctx.db, g.id);
		return `#${g.id} — ${truncate(g.prize, 60)} — <#${g.channelId}> — ends <t:${ts}:R> — ${n} ${n === 1 ? 'entry' : 'entries'}`;
	});
	await reply(i, truncate(lines.join('\n'), 4000));
}

export const giveawayCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('giveaway')
		.setDescription('Run giveaways')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s
				.setName('start')
				.setDescription('Start a giveaway')
				.addStringOption((o) =>
					o
						.setName('prize')
						.setDescription('What is being given away')
						.setMinLength(1)
						.setMaxLength(PRIZE_MAX)
						.setRequired(true),
				)
				.addStringOption((o) =>
					o
						.setName('duration')
						.setDescription('How long it lasts, e.g. 30m, 2h or 1d12h')
						.setRequired(true),
				)
				.addIntegerOption((o) =>
					o
						.setName('winners')
						.setDescription('Number of winners (default 1)')
						.setMinValue(1)
						.setMaxValue(MAX_WINNERS),
				)
				.addChannelOption((o) =>
					o
						.setName('channel')
						.setDescription('Where to post it (default: this channel)')
						.addChannelTypes(
							ChannelType.GuildText,
							ChannelType.GuildAnnouncement,
						),
				)
				.addRoleOption((o) =>
					o.setName('required_role').setDescription('Role needed to enter'),
				)
				.addIntegerOption((o) =>
					o
						.setName('required_level')
						.setDescription('Level needed to enter')
						.setMinValue(1)
						.setMaxValue(MAX_LEVEL),
				),
		)
		.addSubcommand((s) =>
			s.setName('list').setDescription('List the running giveaways'),
		),
	access: COMMAND_ACCESS.giveaway as { level: 'moderator' },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		const sub = i.options.getSubcommand();
		if (sub === 'start') await start(i, ctx, guild);
		else if (sub === 'list') await list(i, ctx, guild);
	},
};
