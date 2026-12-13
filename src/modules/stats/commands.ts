import {
	AttachmentBuilder,
	EmbedBuilder,
	InteractionContextType,
	MessageFlags,
	SlashCommandBuilder,
	type SlashCommandStringOption,
} from 'discord.js';
import { renderStatsChart } from '../../core/canvas/stats-chart.js';
import { createCooldown } from '../../core/cooldown.js';
import { formatDuration } from '../../core/duration.js';
import { COLORS } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { fillDays, lastDays, PERIODS, type Period } from './rules.js';
import { guildDays, memberTotals } from './store.js';

const serverCooldown = createCooldown(10_000);

function periodOption(o: SlashCommandStringOption) {
	return o
		.setName('period')
		.setDescription('How far back to look (default: 7d)')
		.addChoices(
			...(Object.keys(PERIODS) as Period[]).map((p) => ({ name: p, value: p })),
		);
}

export const statsCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('stats')
		.setDescription('Show server and member statistics')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s
				.setName('server')
				.setDescription('Joins, leaves, messages and voice activity')
				.addStringOption(periodOption),
		)
		.addSubcommand((s) =>
			s
				.setName('member')
				.setDescription('Messages and voice time of a member')
				.addUserOption((o) =>
					o.setName('member').setDescription('The member (default: you)'),
				)
				.addStringOption(periodOption),
		),
	access: COMMAND_ACCESS.stats as { level: 'everyone' },
	async execute(i, ctx) {
		const guild = i.guild;
		if (!guild) throw new UserError('This command only works in a server.');
		const period = (i.options.getString('period') ?? '7d') as Period;
		const n = PERIODS[period] ?? PERIODS['7d'];
		const days = lastDays(n, Date.now());
		const from = days[0] as string;

		if (i.options.getSubcommand() === 'server') {
			const cd = serverCooldown.tryConsume(`${guild.id}:${i.user.id}`);
			if (!cd.ok) {
				throw new UserError(
					`Please wait ${formatDuration(Math.ceil(cd.retryAfterMs / 1000))} before using this again.`,
				);
			}
			await i.deferReply();
			const rows = fillDays(guildDays(ctx.db, guild.id, from), days, {
				guildId: guild.id,
				joins: 0,
				leaves: 0,
				messages: 0,
				voiceMinutes: 0,
			});
			const png = await renderStatsChart({
				title: guild.name.slice(0, 60),
				days,
				series: [
					{
						label: 'Joins',
						color: '#57F287',
						values: rows.map((r) => r.joins),
					},
					{
						label: 'Leaves',
						color: '#ED4245',
						values: rows.map((r) => r.leaves),
					},
					{
						label: 'Messages',
						color: '#5865F2',
						values: rows.map((r) => r.messages),
					},
					{
						label: 'Voice minutes',
						color: '#FEE75C',
						values: rows.map((r) => r.voiceMinutes),
					},
				],
			});
			await i.editReply({
				embeds: [
					new EmbedBuilder()
						.setColor(COLORS.info)
						.setTitle(`Server stats — last ${n} days`)
						.setImage('attachment://stats.png'),
				],
				files: [new AttachmentBuilder(png, { name: 'stats.png' })],
				allowedMentions: { parse: [] },
			});
			return;
		}

		const user = i.options.getUser('member') ?? i.user;
		const member =
			guild.members.cache.get(user.id) ??
			(await guild.members.fetch(user.id).catch(() => null));
		const t = memberTotals(ctx.db, guild.id, user.id, from);
		await i.reply({
			embeds: [
				new EmbedBuilder()
					.setColor(COLORS.info)
					.setTitle(`${member?.displayName ?? user.username} — last ${n} days`)
					.addFields(
						{ name: 'Messages', value: t.messages.toLocaleString('en-US') },
						{
							name: 'Voice',
							value:
								t.voiceMinutes > 0
									? formatDuration(t.voiceMinutes * 60)
									: '0 minutes',
						},
					),
			],
			flags: MessageFlags.Ephemeral,
			allowedMentions: { parse: [] },
		});
	},
};
