import type {
	Client,
	Interaction,
	RESTPostAPIApplicationCommandsJSONBody,
	RepliableInteraction,
} from 'discord.js';
import { getGuildConfig } from '../db/guild-config.js';
import { replyError, UserError } from './errors.js';
import type {
	BotContext,
	ComponentHandler,
	ContextMenuCommand,
	Module,
	SlashCommand,
} from './module.js';
import { type Actor, hasLevel } from './permissions.js';

export type Registry = {
	commandsJson(): RESTPostAPIApplicationCommandsJSONBody[];
	handleInteraction(i: Interaction, ctx: BotContext): Promise<void>;
	attachEvents(client: Client, ctx: BotContext): void;
	setup(ctx: BotContext): void;
};

type ActorSource = {
	member?: unknown;
	memberPermissions?: { bitfield: bigint } | null;
	guild?: { ownerId: string } | null;
	user: { id: string };
};

export function actorFromInteraction(i: ActorSource): Actor {
	const roles = (i.member as { roles?: unknown } | null | undefined)?.roles;
	let roleIds: string[] = [];
	if (Array.isArray(roles)) {
		roleIds = roles as string[];
	} else if (roles && typeof roles === 'object' && 'cache' in roles) {
		roleIds = [...(roles as { cache: Map<string, unknown> }).cache.keys()];
	}
	return {
		roleIds,
		permissions: i.memberPermissions?.bitfield ?? 0n,
		isOwner: i.guild?.ownerId === i.user.id,
	};
}

const NO_PERMISSION = "You don't have permission to use this command.";

export function createRegistry(modules: Module[]): Registry {
	const commands = new Map<string, SlashCommand>();
	const menus = new Map<string, ContextMenuCommand>();
	const components: ComponentHandler[] = [];
	const names = new Set<string>();

	for (const m of modules) {
		for (const c of m.commands ?? []) {
			if (names.has(c.data.name))
				throw new Error(`Duplicate command name: ${c.data.name}`);
			names.add(c.data.name);
			commands.set(c.data.name, c);
		}
		for (const c of m.contextMenus ?? []) {
			if (names.has(c.data.name))
				throw new Error(`Duplicate command name: ${c.data.name}`);
			names.add(c.data.name);
			menus.set(c.data.name, c);
		}
		for (const c of m.components ?? []) {
			if (components.some((x) => x.prefix === c.prefix))
				throw new Error(`Duplicate component prefix: ${c.prefix}`);
			components.push(c);
		}
	}

	async function safeReply(
		i: RepliableInteraction,
		message: string,
		ctx: BotContext,
	): Promise<void> {
		try {
			await replyError(i, message);
		} catch (err) {
			ctx.logger.error({ err }, 'Failed to send error reply');
		}
	}

	async function dispatch(i: Interaction, ctx: BotContext): Promise<void> {
		if (i.isChatInputCommand()) {
			const cmd = commands.get(i.commandName);
			if (!cmd) return;
			if (cmd.access.level !== 'everyone') {
				const allowed =
					i.guildId != null &&
					hasLevel(
						actorFromInteraction(i),
						getGuildConfig(ctx.db, i.guildId),
						cmd.access.level,
						cmd.access.native,
					);
				if (!allowed) {
					await replyError(i, NO_PERMISSION);
					return;
				}
			}
			await cmd.execute(i, ctx);
		} else if (
			i.isMessageContextMenuCommand() ||
			i.isUserContextMenuCommand()
		) {
			await menus.get(i.commandName)?.execute(i, ctx);
		} else if (i.isMessageComponent() || i.isModalSubmit()) {
			const h = components.find((c) => i.customId.startsWith(`${c.prefix}:`));
			await h?.execute(i, ctx);
		}
	}

	return {
		commandsJson() {
			return [...commands.values(), ...menus.values()].map((c) =>
				c.data.toJSON(),
			);
		},

		async handleInteraction(i, ctx) {
			try {
				await dispatch(i, ctx);
			} catch (err) {
				if (!i.isRepliable()) {
					ctx.logger.error({ err }, 'Interaction handler failed');
					return;
				}
				if (err instanceof UserError) {
					await safeReply(i, err.message, ctx);
				} else {
					ctx.logger.error({ err }, 'Interaction handler failed');
					await safeReply(i, 'Something went wrong.', ctx);
				}
			}
		},

		setup(ctx) {
			for (const m of modules) {
				try {
					m.setup?.(ctx);
				} catch (err) {
					ctx.logger.error({ err, module: m.name }, 'Module setup failed');
				}
			}
		},

		attachEvents(client, ctx) {
			for (const m of modules) {
				for (const h of m.events ?? []) {
					const handler = h as {
						event: string;
						execute: (ctx: BotContext, ...args: unknown[]) => Promise<void>;
					};
					client.on(handler.event, (...args: unknown[]) => {
						handler.execute(ctx, ...args).catch((err) => {
							ctx.logger.error(
								{ err, event: handler.event, module: m.name },
								'Event handler failed',
							);
						});
					});
				}
			}
		},
	};
}
