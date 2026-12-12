import {
	ChannelType,
	type Guild,
	type GuildMember,
	PermissionFlagsBits,
	type VoiceBasedChannel,
	type VoiceState,
} from 'discord.js';
import { createCooldown } from '../../core/cooldown.js';
import type { BotContext } from '../../core/module.js';
import {
	CREATE_COOLDOWN_MS,
	createRenameLimiter,
	tempChannelName,
} from './rules.js';
import {
	addTemp,
	getTemp,
	isHub,
	listHubs,
	listTemps,
	removeHub,
	removeTemp,
	tempOwnedBy,
} from './store.js';

// Shared by /voice rename and the cleanup below.
export const renameLimiter = createRenameLimiter();
const createCooldowns = createCooldown(CREATE_COOLDOWN_MS);

const EMPTY_REASON = 'Temporary voice channel empty';

function voiceChannel(guild: Guild, id: string): VoiceBasedChannel | null {
	const c = guild.channels.cache.get(id);
	return c?.isVoiceBased() ? c : null;
}

// A bot left alone does not keep the channel alive.
function isEmpty(channel: VoiceBasedChannel): boolean {
	return channel.members.filter((m) => !m.user.bot).size === 0;
}

async function deleteTemp(
	ctx: BotContext,
	channel: VoiceBasedChannel,
): Promise<void> {
	await channel.delete(EMPTY_REASON);
	removeTemp(ctx.db, channel.id);
	renameLimiter.forget(channel.id);
}

async function onLeave(ctx: BotContext, state: VoiceState): Promise<void> {
	const id = state.channelId as string;
	if (!getTemp(ctx.db, id)) return;
	const channel = voiceChannel(state.guild, id);
	if (!channel) {
		removeTemp(ctx.db, id);
		renameLimiter.forget(id);
		return;
	}
	if (isEmpty(channel)) await deleteTemp(ctx, channel);
}

async function onJoinHub(
	ctx: BotContext,
	member: GuildMember,
	hub: VoiceBasedChannel,
): Promise<void> {
	const guild = member.guild;
	const existing = tempOwnedBy(ctx.db, guild.id, member.id);
	const existingChannel = existing && voiceChannel(guild, existing.channelId);
	if (existingChannel) {
		await member.voice.setChannel(existingChannel);
		return;
	}
	if (!createCooldowns.tryConsume(`${guild.id}:${member.id}`).ok) return;
	const parent = hub.parent;
	const channel = await guild.channels.create({
		name: tempChannelName(member.displayName),
		type: ChannelType.GuildVoice,
		parent: hub.parentId,
		permissionOverwrites: [
			...(parent?.permissionOverwrites.cache
				.filter((o) => o.id !== member.id)
				.map((o) => ({
					id: o.id,
					type: o.type,
					allow: o.allow,
					deny: o.deny,
				})) ?? []),
			{
				id: member.id,
				allow: [
					PermissionFlagsBits.ViewChannel,
					PermissionFlagsBits.Connect,
					PermissionFlagsBits.MoveMembers,
				],
			},
		],
		reason: 'Temporary voice channel',
	});
	// The owner's old channel is gone: drop its stale row.
	if (existing) {
		removeTemp(ctx.db, existing.channelId);
		renameLimiter.forget(existing.channelId);
	}
	try {
		addTemp(ctx.db, {
			guildId: guild.id,
			channelId: channel.id,
			ownerId: member.id,
		});
	} catch (err) {
		await channel.delete('Temporary voice channel: rollback').catch(() => {});
		throw err;
	}
	try {
		await member.voice.setChannel(channel);
	} catch (err) {
		// The member left in the meantime.
		ctx.logger.warn({ err, channelId: channel.id }, 'Could not move member');
		await deleteTemp(ctx, channel);
	}
}

export async function onVoiceState(
	ctx: BotContext,
	oldState: VoiceState,
	newState: VoiceState,
): Promise<void> {
	try {
		const member = newState.member ?? oldState.member;
		if (!member) return;
		if (oldState.channelId && oldState.channelId !== newState.channelId) {
			await onLeave(ctx, oldState);
		}
		const hub = newState.channel;
		if (
			!member.user.bot &&
			newState.channelId &&
			newState.channelId !== oldState.channelId &&
			hub &&
			isHub(ctx.db, newState.channelId)
		) {
			await onJoinHub(ctx, member, hub);
		}
	} catch (err) {
		ctx.logger.warn({ err }, 'Temporary voice channel update failed');
	}
}

export async function sweepTemps(ctx: BotContext): Promise<void> {
	for (const guild of ctx.client.guilds.cache.values()) {
		if (!guild.available) continue;
		try {
			for (const hub of listHubs(ctx.db, guild.id)) {
				if (!guild.channels.cache.has(hub.channelId)) {
					removeHub(ctx.db, guild.id, hub.channelId);
				}
			}
		} catch (err) {
			ctx.logger.warn({ err, guildId: guild.id }, 'Hub sweep failed');
		}
	}
	for (const row of listTemps(ctx.db)) {
		try {
			const guild = ctx.client.guilds.cache.get(row.guildId);
			if (!guild?.available) continue;
			const channel = voiceChannel(guild, row.channelId);
			if (!channel) {
				removeTemp(ctx.db, row.channelId);
				renameLimiter.forget(row.channelId);
			} else if (isEmpty(channel)) {
				await deleteTemp(ctx, channel);
			}
		} catch (err) {
			ctx.logger.warn({ err, channelId: row.channelId }, 'Voice sweep failed');
		}
	}
}
