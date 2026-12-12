import {
	type ChatInputCommandInteraction,
	EmbedBuilder,
	type Guild,
	InteractionContextType,
	MessageFlags,
	SlashCommandBuilder,
} from 'discord.js';
import { COLORS, successEmbed } from '../../core/embeds.js';
import { UserError } from '../../core/errors.js';
import type { SlashCommand } from '../../core/module.js';
import { COMMAND_ACCESS } from '../../core/permissions.js';
import { truncate } from '../../core/text.js';
import {
	addTrusted,
	getProtection,
	type ProtectionSettings,
	type RaidAction,
	removeTrusted,
	updateProtection,
} from './store.js';

const FIELD_LIMIT = 1024;

function requireGuild(i: { guild: Guild | null }): Guild {
	if (!i.guild) throw new UserError('This command only works in a server.');
	return i.guild;
}

function requireOwner(i: ChatInputCommandInteraction, guild: Guild): void {
	if (guild.ownerId !== i.user.id) {
		throw new UserError('Only the server owner can change this.');
	}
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

const mark = (on: boolean) => (on ? '✅' : '❌');

const ageLabel = (n: number) => (n === 0 ? 'off' : `${n} day(s)`);

const actionLabel = (a: RaidAction) =>
	a === 'kick' ? 'kicked' : 'timed out for 1 hour';

function raidSummary(s: ProtectionSettings): string {
	return `Anti-raid ${s.antiraidEnabled ? 'enabled' : 'disabled'}. New members during a raid are ${actionLabel(s.raidAction)}. Minimum account age: ${ageLabel(s.minAccountAgeDays)}.`;
}

function view(
	i: ChatInputCommandInteraction,
	s: ProtectionSettings,
): Promise<void> {
	const trusted =
		s.trustedIds.length === 0
			? 'None'
			: truncate(s.trustedIds.map((id) => `<@${id}>`).join(', '), FIELD_LIMIT);
	const embed = new EmbedBuilder()
		.setColor(COLORS.info)
		.setTitle('Protection')
		.setDescription(
			[
				`${mark(s.antiraidEnabled)} Anti-raid — members joining during a raid are ${actionLabel(s.raidAction)}. Minimum account age: ${ageLabel(s.minAccountAgeDays)}.`,
				`${mark(s.antinukeEnabled)} Anti-nuke`,
				`${mark(s.botblockEnabled)} Bot block`,
			].join('\n'),
		)
		.addFields({ name: 'Trusted members', value: trusted })
		.setFooter({
			text: 'The bot needs the View Audit Log, Manage Roles, Kick Members and Moderate Members permissions.',
		});
	return replyWith(i, embed);
}

export const protectionCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName('protection')
		.setDescription('Configure server protection')
		.setContexts(InteractionContextType.Guild)
		.addSubcommand((s) =>
			s
				.setName('antiraid')
				.setDescription('Configure anti-raid')
				.addBooleanOption((o) =>
					o
						.setName('enabled')
						.setDescription('Turn anti-raid on or off')
						.setRequired(true),
				)
				.addStringOption((o) =>
					o
						.setName('action')
						.setDescription('What happens to new members during a raid')
						.addChoices(
							{ name: 'Timeout (1 hour)', value: 'timeout' },
							{ name: 'Kick', value: 'kick' },
						),
				)
				.addIntegerOption((o) =>
					o
						.setName('min_account_age')
						.setDescription('Minimum account age in days (0 = off)')
						.setMinValue(0)
						.setMaxValue(365),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('antinuke')
				.setDescription('Configure anti-nuke (owner only)')
				.addBooleanOption((o) =>
					o
						.setName('enabled')
						.setDescription('Turn anti-nuke on or off')
						.setRequired(true),
				),
		)
		.addSubcommand((s) =>
			s
				.setName('botblock')
				.setDescription('Block unapproved bots (owner only)')
				.addBooleanOption((o) =>
					o
						.setName('enabled')
						.setDescription('Turn bot block on or off')
						.setRequired(true),
				),
		)
		.addSubcommandGroup((g) =>
			g
				.setName('trust')
				.setDescription('Trusted members (owner only)')
				.addSubcommand((s) =>
					s
						.setName('add')
						.setDescription('Trust a member')
						.addUserOption((o) =>
							o
								.setName('member')
								.setDescription('The member')
								.setRequired(true),
						),
				)
				.addSubcommand((s) =>
					s
						.setName('remove')
						.setDescription('Stop trusting a member')
						.addUserOption((o) =>
							o
								.setName('member')
								.setDescription('The member')
								.setRequired(true),
						),
				),
		)
		.addSubcommand((s) =>
			s.setName('view').setDescription('Show the protection settings'),
		),
	access: COMMAND_ACCESS.protection as { level: 'admin'; native: bigint },
	async execute(i, ctx) {
		const guild = requireGuild(i);
		const db = ctx.db;
		const sub = i.options.getSubcommand();
		if (i.options.getSubcommandGroup(false) === 'trust') {
			requireOwner(i, guild);
			const user = i.options.getUser('member', true);
			if (sub === 'add') {
				if (user.bot) throw new UserError('Bots cannot be trusted.');
				await reply(
					i,
					`<@${user.id}> ${addTrusted(db, guild.id, user.id) ? 'is now trusted.' : 'is already trusted.'}`,
				);
			} else {
				await reply(
					i,
					`<@${user.id}> ${removeTrusted(db, guild.id, user.id) ? 'is no longer trusted.' : 'was not trusted.'}`,
				);
			}
		} else if (sub === 'antiraid') {
			const patch: Partial<Omit<ProtectionSettings, 'trustedIds'>> = {
				antiraidEnabled: i.options.getBoolean('enabled', true),
			};
			const action = i.options.getString('action');
			if (action !== null) patch.raidAction = action as RaidAction;
			const age = i.options.getInteger('min_account_age');
			if (age !== null) patch.minAccountAgeDays = age;
			await reply(i, raidSummary(updateProtection(db, guild.id, patch)));
		} else if (sub === 'antinuke' || sub === 'botblock') {
			requireOwner(i, guild);
			const on = i.options.getBoolean('enabled', true);
			const nuke = sub === 'antinuke';
			updateProtection(
				db,
				guild.id,
				nuke ? { antinukeEnabled: on } : { botblockEnabled: on },
			);
			await reply(
				i,
				`${nuke ? 'Anti-nuke' : 'Bot block'} ${on ? 'enabled' : 'disabled'}.`,
			);
		} else {
			await view(i, getProtection(db, guild.id));
		}
	},
};
