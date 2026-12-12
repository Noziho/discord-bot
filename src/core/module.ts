import type {
	ChatInputCommandInteraction,
	Client,
	ClientEvents,
	MessageComponentInteraction,
	MessageContextMenuCommandInteraction,
	ModalSubmitInteraction,
	RESTPostAPIApplicationCommandsJSONBody,
	UserContextMenuCommandInteraction,
} from 'discord.js';
import type { Logger } from 'pino';
import type { Db } from '../db/index.js';
import type { PermissionLevel } from './permissions.js';

export type Scheduler = {
	schedule(
		type: string,
		guildId: string,
		runAt: Date,
		payload: unknown,
	): number;
	cancel(id: number): void;
	on(
		type: string,
		handler: (task: {
			id: number;
			guildId: string;
			payload: unknown;
		}) => Promise<void>,
	): void;
	tick(now?: Date): Promise<void>;
	start(intervalMs?: number): void;
	/** Stops the timer and waits for the task in progress, if any. */
	stop(): Promise<void>;
};

export type BotContext = {
	client: Client;
	db: Db;
	logger: Logger;
	scheduler: Scheduler;
};

type CommandData = {
	name: string;
	toJSON(): RESTPostAPIApplicationCommandsJSONBody;
};

export type SlashCommand = {
	data: CommandData;
	access: { level: PermissionLevel; native?: bigint };
	execute(i: ChatInputCommandInteraction, ctx: BotContext): Promise<void>;
};

export type ContextMenuCommand = {
	data: CommandData;
	execute(
		i: MessageContextMenuCommandInteraction | UserContextMenuCommandInteraction,
		ctx: BotContext,
	): Promise<void>;
};

export type ComponentHandler = {
	prefix: string;
	execute(
		i: MessageComponentInteraction | ModalSubmitInteraction,
		ctx: BotContext,
	): Promise<void>;
};

export type EventHandler = {
	[K in keyof ClientEvents]: {
		event: K;
		execute(ctx: BotContext, ...args: ClientEvents[K]): Promise<void>;
	};
}[keyof ClientEvents];

export type Module = {
	name: string;
	commands?: SlashCommand[];
	contextMenus?: ContextMenuCommand[];
	components?: ComponentHandler[];
	events?: EventHandler[];
};
