# Socle + Config + Modération/Logs/Signalement — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un bot Discord qui démarre, se configure par `/config`, et offre la modération à deux niveaux, les logs serveur et les signalements (étapes 1 et 2 de la §9 de la conception).

**Architecture:** Node + TypeScript ESM. Un registre route chaque interaction/événement vers des modules indépendants (`src/modules/*`) qui ne partagent que `src/core` et `src/db`. La logique décisionnelle (permissions, hiérarchie, durées, numéros de cas, formatage) est en fonctions pures testées ; les handlers Discord sont de fines couches vérifiées manuellement.

**Tech Stack:** Node ≥ 22, TypeScript strict, discord.js 14.28, better-sqlite3 13 + drizzle-orm 0.45 / drizzle-kit, zod 4, pino, Vitest, Biome, tsx.

**Spec:** `docs/superpowers/specs/2026-12-10-bot-discord-design.md`

## Global Constraints

- Node.js ≥ 22, TypeScript `strict: true`, `"type": "module"`, `module`/`moduleResolution`: `NodeNext`.
- Noms de commandes, sous-commandes et options **en anglais** (table §7.0 de la conception, elle fait foi). Tous les textes vus sur Discord (réponses, embeds, erreurs, MP, logs du salon) **en anglais**. Tout le code (logs console, erreurs de démarrage, script de déploiement, commentaires, tests) est aussi en anglais ; seul le README est en français.
- Toute donnée en BDD porte un `guild_id`. Commandes désactivées en MP (`setContexts(InteractionContextType.Guild)`).
- Commandes de modération **sans** `default_member_permissions` : vérification dans le code uniquement.
- Une erreur dans un handler ne fait jamais tomber le processus ; l'utilisateur reçoit en éphémère « Something went wrong. »
- Secrets via `.env` : `DISCORD_TOKEN`, `CLIENT_ID`, `DEV_GUILD_ID` (optionnel), `DATABASE_PATH` (défaut `./data/bot.db`), `LOG_LEVEL` (défaut `info`). `.env` dans `.gitignore`, `.env.example` commité.
- Limites Discord à respecter : raison d'audit log ≤ 512 caractères, valeur de champ d'embed ≤ 1024, description ≤ 4096 ; timeout ≤ 28 jours ; `/clear` 1–100 messages de moins de 14 jours ; `delete_days` 0–7.
- Si `better-sqlite3` ne s'installe pas sur la version de Node présente (pas de binaire précompilé), s'arrêter et le signaler — ne pas changer de BDD sans accord.

## Review Focus

1. **Le bot n'a pas la permission ou son rôle est sous la cible** → message d'erreur français clair, **aucun** cas créé, aucun MP envoyé. (Test : Task 4 `checkHierarchy` bot_too_low + Task 10 `runSanction` n'écrit rien si la vérif échoue.)
2. **La cible a quitté le serveur** → `/ban` et `/unban` fonctionnent par ID ; `/kick`, `/timeout`, `/warn` répondent « This member is not in the server. » (Task 10.)
3. **MP fermés chez la cible** → la sanction s'applique quand même, le cas est créé. (Task 10 `runSanction` avec `sendDm` qui rejette.)
4. **Raison ou contenu trop long** (raison de 2 000 caractères, message supprimé de 4 000) → tronqué avec « … », jamais de rejet d'API. (Task 3 `truncate` + Task 11 formateurs.)
5. **Message supprimé hors cache** (partial) → log avec « unknown content », pas de crash. (Task 11.)

---

## File Structure

```
package.json, tsconfig.json, biome.json, vitest.config.ts, drizzle.config.ts
.gitignore, .env.example, README.md
drizzle/                         migrations générées par drizzle-kit (commitées)
scripts/deploy-commands.ts       enregistrement des commandes
src/
  index.ts                       point d'entrée
  env.ts                         lecture/validation de l'environnement
  core/
    logger.ts                    instance pino
    text.ts                      truncate
    duration.ts                  parseDuration, formatDuration
    cooldown.ts                  createCooldown
    bot-actions.ts               mémoire courte des actions faites par le bot (anti double log)
    permissions.ts               hasLevel, checkHierarchy, hierarchyMessage
    embeds.ts                    successEmbed, errorEmbed, infoEmbed, COLORS
    errors.ts                    UserError, replyError
    module.ts                    types Module, SlashCommand, ...
    registry.ts                  createRegistry
    scheduler.ts                 createScheduler
    client.ts                    createClient
  db/
    schema.ts                    tables
    index.ts                     createDb
    guild-config.ts              accès à guild_config
  modules/
    index.ts                     allModules
    config/index.ts, config/format.ts
    moderation/index.ts, moderation/cases.ts, moderation/sanction.ts, moderation/commands/*.ts
    logs/index.ts, logs/format.ts
    report/index.ts
tests/                           miroir de src/ (ex. tests/core/duration.test.ts)
```

---

### Task 1: Projet, environnement, logger

**Files:**
- Create: `package.json`, `tsconfig.json`, `biome.json`, `vitest.config.ts`, `.gitignore`, `.env.example`, `src/env.ts`, `src/core/logger.ts`
- Test: `tests/env.test.ts`

**Interfaces:**
- Produces: `type Env = { DISCORD_TOKEN: string; CLIENT_ID: string; DEV_GUILD_ID?: string; DATABASE_PATH: string; LOG_LEVEL: 'fatal'|'error'|'warn'|'info'|'debug'|'trace' }` ; `loadEnv(source?: Record<string, string | undefined>): Env` (défaut `process.env`, lance une `Error` listant les variables invalides) ; `logger: pino.Logger` exporté par `src/core/logger.ts` (niveau depuis `process.env.LOG_LEVEL ?? 'info'`).
- Scripts npm : `dev` (`tsx watch src/index.ts`), `build` (`tsc`), `start` (`node dist/index.js`), `test` (`vitest run`), `lint` (`biome check .`), `deploy` (`tsx scripts/deploy-commands.ts`), `db:generate` (`drizzle-kit generate`).
- Dépendances : `discord.js@^14.28`, `better-sqlite3@^13`, `drizzle-orm@^0.45`, `zod@^4`, `pino`, `dotenv` ; dev : `typescript`, `tsx`, `vitest`, `@biomejs/biome`, `drizzle-kit`, `@types/node`, `@types/better-sqlite3`, `pino-pretty`.
- `tsconfig`: `rootDir: src`, `outDir: dist`, `include: ["src"]`. `.gitignore`: `node_modules`, `dist`, `data`, `.env`.

- [ ] **Step 1: `npm init`, installer les dépendances, écrire les fichiers de config**
- [ ] **Step 2: Écrire le test qui échoue**

```ts
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/env.js';

describe('loadEnv', () => {
  it('applique les valeurs par défaut', () => {
    const env = loadEnv({ DISCORD_TOKEN: 't', CLIENT_ID: '123' });
    expect(env.DATABASE_PATH).toBe('./data/bot.db');
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.DEV_GUILD_ID).toBeUndefined();
  });
  it('échoue en nommant la variable manquante', () => {
    expect(() => loadEnv({ CLIENT_ID: '123' })).toThrow(/DISCORD_TOKEN/);
  });
  it('traite une chaîne vide comme absente', () => {
    expect(() => loadEnv({ DISCORD_TOKEN: '', CLIENT_ID: '1' })).toThrow(/DISCORD_TOKEN/);
  });
});
```

- [ ] **Step 3: `npm test` → FAIL (module introuvable)**
- [ ] **Step 4: Implémenter `loadEnv` (schéma zod) et `logger`**
- [ ] **Step 5: `npm test` → PASS ; `npm run build` et `npm run lint` sans erreur**
- [ ] **Step 6: Commit** `chore: initialise le projet TypeScript`

---

### Task 2: Base de données et configuration par serveur

**Files:**
- Create: `src/db/schema.ts`, `src/db/index.ts`, `src/db/guild-config.ts`, `drizzle.config.ts`, `drizzle/` (généré)
- Test: `tests/db/guild-config.test.ts`

**Interfaces:**
- Produces (`schema.ts`) :
  - `guildConfig` : `guildId` text PK, `logChannelId` text null, `modLogChannelId` text null, `reportChannelId` text null, `modRoleIds` text JSON défaut `'[]'`, `adminRoleIds` text JSON défaut `'[]'`, `dmOnSanction` integer boolean défaut `true`, `updatedAt` integer timestamp.
  - `modCase` : `id` integer PK auto, `guildId`, `caseNumber` integer, `type` text (`'ban'|'unban'|'kick'|'timeout'|'untimeout'|'warn'|'unwarn'|'clear'`), `targetId` text null, `moderatorId` text, `reason` text null, `durationSeconds` integer null, `createdAt` integer timestamp, `active` integer boolean défaut `true`. **Index unique `(guildId, caseNumber)`.**
  - `scheduledTask` : `id` PK auto, `type` text, `guildId` text, `runAt` integer timestamp, `payload` text JSON, `done` boolean défaut `false`. Index `(done, runAt)`.
- Produces (`index.ts`) : `type Db = BetterSQLite3Database<typeof schema>` ; `createDb(path: string): Db` — crée le dossier parent si besoin (sauf `':memory:'`), active `journal_mode = WAL`, applique les migrations de `fileURLToPath(new URL('../../drizzle', import.meta.url))`.
- Produces (`guild-config.ts`) : `type GuildConfig = { guildId: string; logChannelId: string | null; modLogChannelId: string | null; reportChannelId: string | null; modRoleIds: string[]; adminRoleIds: string[]; dmOnSanction: boolean }` ;
  `getGuildConfig(db: Db, guildId: string): GuildConfig` (renvoie les valeurs par défaut sans écrire si absent) ;
  `updateGuildConfig(db: Db, guildId: string, patch: Partial<Omit<GuildConfig, 'guildId'>>): GuildConfig` (upsert) ;
  `addRole(db, guildId, list: 'mod' | 'admin', roleId: string): GuildConfig` (sans doublon) ;
  `removeRole(db, guildId, list: 'mod' | 'admin', roleId: string): GuildConfig`.

- [ ] **Step 1: Écrire `schema.ts`, `drizzle.config.ts`, lancer `npm run db:generate`** → un fichier SQL apparaît dans `drizzle/`.
- [ ] **Step 2: Écrire les tests qui échouent** (BDD `createDb(':memory:')` neuve par test)

```ts
it('renvoie les valeurs par défaut pour un serveur inconnu', () => {
  expect(getGuildConfig(db, 'g1')).toEqual({ guildId: 'g1', logChannelId: null, modLogChannelId: null,
    reportChannelId: null, modRoleIds: [], adminRoleIds: [], dmOnSanction: true });
});
it('update crée puis modifie la ligne', () => {
  updateGuildConfig(db, 'g1', { logChannelId: 'c1' });
  expect(updateGuildConfig(db, 'g1', { dmOnSanction: false })).toMatchObject({ logChannelId: 'c1', dmOnSanction: false });
});
it('addRole ne duplique pas et removeRole retire', () => {
  addRole(db, 'g1', 'mod', 'r1'); addRole(db, 'g1', 'mod', 'r1');
  expect(getGuildConfig(db, 'g1').modRoleIds).toEqual(['r1']);
  expect(removeRole(db, 'g1', 'mod', 'r1').modRoleIds).toEqual([]);
});
it('isole les serveurs', () => {
  addRole(db, 'g1', 'admin', 'r1');
  expect(getGuildConfig(db, 'g2').adminRoleIds).toEqual([]);
});
```

- [ ] **Step 3: `npm test` → FAIL**
- [ ] **Step 4: Implémenter `createDb` et `guild-config.ts`**
- [ ] **Step 5: `npm test` → PASS**
- [ ] **Step 6: Commit** `feat(db): schéma, migrations et config par serveur`

---

### Task 3: Utilitaires purs : texte, durées, cooldown, actions du bot

**Files:**
- Create: `src/core/text.ts`, `src/core/duration.ts`, `src/core/cooldown.ts`, `src/core/bot-actions.ts`
- Test: `tests/core/text.test.ts`, `tests/core/duration.test.ts`, `tests/core/cooldown.test.ts`, `tests/core/bot-actions.test.ts`

**Interfaces:**
- `truncate(text: string, max: number): string` — renvoie tel quel si `length ≤ max`, sinon `max - 1` caractères + `'…'`.
- `parseDuration(input: string): number | null` — secondes. Unités `s`, `m`, `h`, `d` (ou `j`), `w` ; combinables (`1h30m`) ; espaces et casse ignorés ; `null` si invalide ou total 0.
- `formatDuration(seconds: number): string` — ex. `90061` → `'1d 1h 1m 1s'`, `600` → `'10m'`.
- `MAX_TIMEOUT_SECONDS = 2_419_200` (28 j), exporté par `duration.ts`.
- `createCooldown(ms: number): { tryConsume(key: string, now?: number): { ok: true } | { ok: false; retryAfterMs: number } }`.
- `markBotAction(guildId: string, userId: string, type: 'ban'|'unban'|'kick', caseNumber: number, now?: number): void` ; `consumeBotAction(guildId, userId, type, now?): number | null` — renvoie le numéro de cas si marqué il y a ≤ 30 s, et l'efface ; sinon `null`. `resetBotActions(): void` pour les tests.

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
expect(truncate('abc', 5)).toBe('abc');
expect(truncate('a'.repeat(600), 512)).toHaveLength(512);
expect(truncate('a'.repeat(600), 512).endsWith('…')).toBe(true);

expect(parseDuration('10m')).toBe(600);
expect(parseDuration('2h')).toBe(7200);
expect(parseDuration('1j')).toBe(86400);
expect(parseDuration('1d')).toBe(86400);
expect(parseDuration('1h30m')).toBe(5400);
expect(parseDuration(' 1H 30M ')).toBe(5400);
expect(parseDuration('2w')).toBe(1_209_600);
for (const bad of ['', 'abc', '10', '0m', '-5m', '5x']) expect(parseDuration(bad)).toBeNull();
expect(formatDuration(600)).toBe('10m');
expect(formatDuration(90061)).toBe('1d 1h 1m 1s');

const cd = createCooldown(60_000);
expect(cd.tryConsume('u1', 0)).toEqual({ ok: true });
expect(cd.tryConsume('u1', 10_000)).toEqual({ ok: false, retryAfterMs: 50_000 });
expect(cd.tryConsume('u2', 10_000)).toEqual({ ok: true });
expect(cd.tryConsume('u1', 60_000)).toEqual({ ok: true });

markBotAction('g', 'u', 'ban', 7, 0);
expect(consumeBotAction('g', 'u', 'ban', 1_000)).toBe(7);
expect(consumeBotAction('g', 'u', 'ban', 1_000)).toBeNull();
markBotAction('g', 'u', 'ban', 8, 0);
expect(consumeBotAction('g', 'u', 'ban', 31_000)).toBeNull();
```

- [ ] **Step 2: `npm test` → FAIL**
- [ ] **Step 3: Implémenter les quatre fichiers**
- [ ] **Step 4: `npm test` → PASS**
- [ ] **Step 5: Commit** `feat(core): durées, troncature, cooldown, actions du bot`

---

### Task 4: Permissions à deux niveaux et hiérarchie

**Files:**
- Create: `src/core/permissions.ts`
- Test: `tests/core/permissions.test.ts`

**Interfaces:**
- `type PermissionLevel = 'everyone' | 'moderator' | 'admin'`
- `type Actor = { roleIds: string[]; permissions: bigint; isOwner: boolean }`
- `hasLevel(actor: Actor, config: Pick<GuildConfig, 'modRoleIds' | 'adminRoleIds'>, level: PermissionLevel, nativePermission?: bigint): boolean`
  Règles (§7 de la conception) : `everyone` → vrai. Propriétaire ou `PermissionFlagsBits.Administrator` → vrai. Si `nativePermission` est présent dans `actor.permissions` → vrai. `admin` → un rôle ∈ `adminRoleIds`. `moderator` → un rôle ∈ `modRoleIds ∪ adminRoleIds`.
- `type HierarchyInput = { actorId: string; actorTopPosition: number; actorIsOwner: boolean; targetId: string; targetTopPosition: number; ownerId: string; botTopPosition: number }`
- `type HierarchyFailure = 'self' | 'owner' | 'actor_too_low' | 'bot_too_low'`
- `checkHierarchy(i: HierarchyInput): { ok: true } | { ok: false; reason: HierarchyFailure }` — vérifiés dans cet ordre : `self`, `owner`, `actor_too_low` (`!actorIsOwner && actorTopPosition <= targetTopPosition`), `bot_too_low` (`botTopPosition <= targetTopPosition`).
- `hierarchyMessage(reason: HierarchyFailure): string` — `self` : « You can't sanction yourself. » ; `owner` : « You can't sanction the server owner. » ; `actor_too_low` : « This member has a role equal to or higher than yours. » ; `bot_too_low` : « My role is too low to sanction this member. »
- `COMMAND_ACCESS: Record<string, { level: PermissionLevel; native?: bigint }>` :
  `warn|warnings|unwarn|timeout|untimeout` → moderator + ModerateMembers ; `clear` → moderator + ManageMessages ; `kick` → admin + KickMembers ; `ban|unban` → admin + BanMembers ; `config` → admin + ManageGuild ; `report` → everyone.

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
const cfg = { modRoleIds: ['mod'], adminRoleIds: ['adm'] };
const actor = (roleIds: string[], permissions = 0n, isOwner = false) => ({ roleIds, permissions, isOwner });
const { ModerateMembers, BanMembers, Administrator } = PermissionFlagsBits;

expect(hasLevel(actor([]), cfg, 'everyone')).toBe(true);
expect(hasLevel(actor(['mod']), cfg, 'moderator', ModerateMembers)).toBe(true);
expect(hasLevel(actor(['mod']), cfg, 'admin', BanMembers)).toBe(false);   // un modérateur ne bannit pas
expect(hasLevel(actor(['adm']), cfg, 'moderator', ModerateMembers)).toBe(true); // admin ⊃ modérateur
expect(hasLevel(actor([], BanMembers), cfg, 'admin', BanMembers)).toBe(true);   // permission native
expect(hasLevel(actor([], ModerateMembers), cfg, 'admin', BanMembers)).toBe(false);
expect(hasLevel(actor([], Administrator), cfg, 'admin', BanMembers)).toBe(true);
expect(hasLevel(actor([], 0n, true), cfg, 'admin', BanMembers)).toBe(true);
expect(hasLevel(actor(['autre']), cfg, 'moderator', ModerateMembers)).toBe(false);

const base = { actorId: 'a', actorTopPosition: 5, actorIsOwner: false, targetId: 't', targetTopPosition: 3, ownerId: 'o', botTopPosition: 10 };
expect(checkHierarchy(base)).toEqual({ ok: true });
expect(checkHierarchy({ ...base, targetId: 'a' })).toEqual({ ok: false, reason: 'self' });
expect(checkHierarchy({ ...base, targetId: 'o' })).toEqual({ ok: false, reason: 'owner' });
expect(checkHierarchy({ ...base, targetTopPosition: 5 })).toEqual({ ok: false, reason: 'actor_too_low' });
expect(checkHierarchy({ ...base, targetTopPosition: 7, actorIsOwner: true })).toEqual({ ok: true });
expect(checkHierarchy({ ...base, actorIsOwner: true, targetTopPosition: 10 })).toEqual({ ok: false, reason: 'bot_too_low' });
```

- [ ] **Step 2: `npm test` → FAIL**
- [ ] **Step 3: Implémenter `permissions.ts`**
- [ ] **Step 4: `npm test` → PASS**
- [ ] **Step 5: Commit** `feat(core): permissions à deux niveaux et hiérarchie`

---

### Task 5: Contrat de module, registre, erreurs, embeds

**Files:**
- Create: `src/core/module.ts`, `src/core/registry.ts`, `src/core/errors.ts`, `src/core/embeds.ts`
- Test: `tests/core/registry.test.ts`

**Interfaces:**
- `module.ts` :
  ```ts
  type BotContext = { client: Client; db: Db; logger: Logger; scheduler: Scheduler };
  type SlashCommand = { data: { name: string; toJSON(): RESTPostAPIApplicationCommandsJSONBody }; access: { level: PermissionLevel; native?: bigint }; execute(i: ChatInputCommandInteraction, ctx: BotContext): Promise<void> };
  type ContextMenuCommand = { data: { name: string; toJSON(): RESTPostAPIApplicationCommandsJSONBody }; execute(i: MessageContextMenuCommandInteraction | UserContextMenuCommandInteraction, ctx: BotContext): Promise<void> };
  type ComponentHandler = { prefix: string; execute(i: MessageComponentInteraction | ModalSubmitInteraction, ctx: BotContext): Promise<void> };
  type EventHandler = { [K in keyof ClientEvents]: { event: K; execute(ctx: BotContext, ...args: ClientEvents[K]): Promise<void> } }[keyof ClientEvents];
  type Module = { name: string; commands?: SlashCommand[]; contextMenus?: ContextMenuCommand[]; components?: ComponentHandler[]; events?: EventHandler[] };
  ```
  Le type `Scheduler` (forme décrite en Task 6) est **déclaré ici** dans `module.ts` ; Task 6 l'implémente. Ainsi le build passe dès cette tâche.
- Consumes: `hasLevel`, `COMMAND_ACCESS` (Task 4), `getGuildConfig`, `Db` (Task 2), `logger` (Task 1).
- `errors.ts` : `class UserError extends Error` (message montré tel quel à l'utilisateur) ; `replyError(i: RepliableInteraction, message: string): Promise<void>` — `followUp` si déjà répondu/différé, sinon `reply`, toujours éphémère, embed `errorEmbed`.
- `embeds.ts` : `COLORS = { success: 0x57f287, error: 0xed4245, info: 0x5865f2, warning: 0xfee75c }` ; `successEmbed(description: string): EmbedBuilder`, `errorEmbed(...)`, `infoEmbed(...)`.
- `registry.ts` : `createRegistry(modules: Module[]): Registry` où
  `type Registry = { commandsJson(): RESTPostAPIApplicationCommandsJSONBody[]; handleInteraction(i: Interaction, ctx: BotContext): Promise<void>; attachEvents(client: Client, ctx: BotContext): void }`.
  - Lance une `Error` si deux commandes ont le même nom ou deux composants le même préfixe.
  - `handleInteraction` : commande slash → vérifie `access` via `hasLevel` (acteur construit depuis `i.member`, config via `getGuildConfig`) ; refus → `replyError(i, "You don't have permission to use this command.")`. Composant/modal → handler dont `customId` commence par `prefix + ':'`.
  - Toute exception : `UserError` → `replyError(i, err.message)` ; autre → `logger.error` + `replyError(i, 'Something went wrong.')`. Une erreur dans `replyError` elle-même est loguée et avalée.
  - `attachEvents` : enregistre chaque `EventHandler` avec le même filet (`logger.error`, pas de rejet).

- [ ] **Step 1: Écrire les tests qui échouent** — avec de fausses interactions (objets minimaux : `isChatInputCommand()`, `commandName`, `member`, `guildId`, `reply`/`followUp` espionnés via `vi.fn()`, `replied`, `deferred`) et `createDb(':memory:')`.

```ts
it('refuse un nom de commande en double', () => {
  expect(() => createRegistry([modA, modAWithSameCommand])).toThrow(/ping/);
});
it('route vers la bonne commande', async () => { /* execute appelé une fois */ });
it("refuse un membre sans le niveau requis, sans exécuter", async () => {
  /* commande access admin+BanMembers, membre sans rôle → execute non appelé, reply éphémère contenant "permission" */
});
it('transforme une UserError en réponse éphémère avec son message', async () => { /* reply contient le message */ });
it('masque une erreur inattendue et la logue', async () => {
  /* execute lance new Error('boom') → reply contient "Something went wrong." et logger.error appelé */
});
it('utilise followUp si l’interaction est déjà différée', async () => { /* deferred: true → followUp appelé, pas reply */ });
it('route un bouton par préfixe', async () => { /* customId "report:close:42" → handler prefix "report" */ });
it("un événement qui lance n'interrompt rien", async () => { /* emit sur un EventEmitter → logger.error appelé, pas d'exception */ });
```

- [ ] **Step 2: `npm test` → FAIL**
- [ ] **Step 3: Implémenter les quatre fichiers**
- [ ] **Step 4: `npm test` → PASS**
- [ ] **Step 5: Commit** `feat(core): registre de modules et gestion d'erreurs`

---

### Task 6: Planificateur persistant

**Files:**
- Create: `src/core/scheduler.ts`
- Test: `tests/core/scheduler.test.ts`

**Interfaces:**
- `Scheduler` (déclaré dans `src/core/module.ts` en Task 5) = `{ schedule(type: string, guildId: string, runAt: Date, payload: unknown): number; cancel(id: number): void; on(type: string, handler: (task: { id: number; guildId: string; payload: unknown }) => Promise<void>): void; tick(now?: Date): Promise<void>; start(intervalMs?: number): void; stop(): void }`
- `createScheduler(db: Db, logger: Logger): Scheduler`. `start` défaut 15 000 ms. `tick` exécute toutes les tâches `done = false` et `runAt ≤ now`, puis les marque `done` — même si le handler lance (erreur loguée, pas de relance). Tâche sans handler : laissée en place, avertissement logué une fois.

- [ ] **Step 1: Tests qui échouent** : tâche échue exécutée une fois puis plus jamais ; tâche future ignorée ; `cancel` empêche l'exécution ; un handler qui lance n'empêche pas les autres et la tâche est marquée faite ; les tâches survivent à un nouveau `createScheduler` sur la même BDD (fichier temporaire).
- [ ] **Step 2: `npm test` → FAIL**
- [ ] **Step 3: Implémenter**
- [ ] **Step 4: `npm test` → PASS**
- [ ] **Step 5: Commit** `feat(core): planificateur persistant`

---

### Task 7: Client, démarrage, déploiement des commandes, README

**Files:**
- Create: `src/core/client.ts`, `src/modules/index.ts`, `src/index.ts`, `scripts/deploy-commands.ts`, `README.md` (remplace l'actuel)

**Interfaces:**
- `createClient(): Client` — intents `Guilds, GuildMembers, GuildMessages, MessageContent, GuildModeration, GuildVoiceStates, GuildMessageReactions, GuildExpressions` ; partials `Message, Channel, GuildMember, User`.
- `allModules: Module[]` (vide pour l'instant, rempli par les tâches suivantes).
- `src/index.ts` : `dotenv/config` → `loadEnv` → `createDb(env.DATABASE_PATH)` → `createScheduler` → `createRegistry(allModules)` → client ; `interactionCreate` → `registry.handleInteraction` ; `attachEvents` ; `clientReady` → `scheduler.start()` + log `Connecté en tant que <tag>` ; `process.on('unhandledRejection' | 'uncaughtException')` → `logger.error`. Erreur de démarrage (env, BDD) → log fatal + `process.exit(1)`.
- `deploy-commands.ts` : `PUT` de `registry.commandsJson()` sur `Routes.applicationGuildCommands(CLIENT_ID, DEV_GUILD_ID)` si défini, sinon `Routes.applicationCommands(CLIENT_ID)` ; affiche le nombre de commandes et la cible.
- README (français) : créer l'application sur le portail développeur, activer les intents **Server Members** et **Message Content**, lien d'invitation avec scopes `bot applications.commands` et permission Administrateur, remplir `.env`, `npm install`, `npm run deploy`, `npm run dev` / `npm run build && npm start`.

- [ ] **Step 1: Implémenter les fichiers**
- [ ] **Step 2: `npm run build` et `npm run lint` → sans erreur ; `npm test` → PASS**
- [ ] **Step 3: Vérification manuelle (nécessite un token)** : avec `.env` rempli, `npm run dev` affiche « Connecté en tant que … » ; sans `DISCORD_TOKEN`, le processus s'arrête avec un message nommant la variable. Si aucun token n'est disponible, noter l'étape comme non vérifiée.
- [ ] **Step 4: Commit** `feat: démarrage du bot et déploiement des commandes`

---

### Task 8: Module config (`/config`)

**Files:**
- Create: `src/modules/config/index.ts`, `src/modules/config/format.ts`
- Modify: `src/modules/index.ts` (ajouter le module)
- Test: `tests/modules/config/format.test.ts`

**Interfaces:**
- Consumes: `getGuildConfig`, `updateGuildConfig`, `addRole`, `removeRole` (Task 2) ; `COMMAND_ACCESS.config` (Task 4).
- Commande `/config`, sous-commandes (§7.0) : `logs channel`, `modlogs channel`, `reports channel` (option `channel` de type salon textuel, **requise** ; pas d'option « désactiver » en phase 1 — décision de Claude, `/config … ` réécrit simplement la valeur), `modroles add|remove role`, `adminroles add|remove role` (groupes de sous-commandes), `dm enable|disable`, `view`.
- `formatConfig(config: GuildConfig): string` — une ligne par réglage, salons en `<#id>`, rôles en `<@&id>`, valeur absente → « not set », liste vide → « none », dm → « enabled » / « disabled ».
- Réponses éphémères `successEmbed` (ex. « Log channel set to <#id> »).

- [ ] **Step 1: Test qui échoue** sur `formatConfig` : config par défaut → contient « not set » trois fois, « none » deux fois, « enabled » ; config remplie → contient `<#c1>`, `<@&r1>`, « disabled ».
- [ ] **Step 2: `npm test` → FAIL**
- [ ] **Step 3: Implémenter `formatConfig` puis la commande**
- [ ] **Step 4: `npm test` → PASS ; build OK**
- [ ] **Step 5: Vérification manuelle** sur le serveur de test : chaque sous-commande, puis `/config view` reflète les changements ; un membre sans « Gérer le serveur » ni rôle admin est refusé.
- [ ] **Step 6: Commit** `feat(config): commande /config`

---

### Task 9: Cas de modération (BDD)

**Files:**
- Create: `src/modules/moderation/cases.ts`
- Test: `tests/modules/moderation/cases.test.ts`

**Interfaces:**
- `type CaseType = 'ban'|'unban'|'kick'|'timeout'|'untimeout'|'warn'|'unwarn'|'clear'`
- `type ModCase = { id: number; guildId: string; caseNumber: number; type: CaseType; targetId: string | null; moderatorId: string; reason: string | null; durationSeconds: number | null; createdAt: Date; active: boolean }`
- `createCase(db: Db, input: { guildId: string; type: CaseType; targetId: string | null; moderatorId: string; reason?: string | null; durationSeconds?: number | null }): ModCase` — `caseNumber = max(caseNumber du serveur) + 1` dans une transaction.
- `listActiveWarnings(db, guildId, targetId): ModCase[]` — type `warn`, `active`, du plus récent au plus ancien.
- `deactivateWarning(db, guildId, caseNumber): ModCase | null` — `null` si le cas n'existe pas, n'est pas un `warn` ou est déjà inactif.

- [ ] **Step 1: Tests qui échouent**

```ts
expect(createCase(db, { guildId: 'g1', type: 'warn', targetId: 'u', moderatorId: 'm' }).caseNumber).toBe(1);
expect(createCase(db, { guildId: 'g1', type: 'ban', targetId: 'u', moderatorId: 'm' }).caseNumber).toBe(2);
expect(createCase(db, { guildId: 'g2', type: 'warn', targetId: 'u', moderatorId: 'm' }).caseNumber).toBe(1); // par serveur
expect(listActiveWarnings(db, 'g1', 'u').map(c => c.caseNumber)).toEqual([1]);
expect(deactivateWarning(db, 'g1', 1)?.active).toBe(false);
expect(deactivateWarning(db, 'g1', 1)).toBeNull();  // déjà inactif
expect(deactivateWarning(db, 'g1', 2)).toBeNull();  // pas un warn
expect(deactivateWarning(db, 'g1', 99)).toBeNull();
expect(listActiveWarnings(db, 'g1', 'u')).toEqual([]);
```

- [ ] **Step 2: `npm test` → FAIL**
- [ ] **Step 3: Implémenter**
- [ ] **Step 4: `npm test` → PASS**
- [ ] **Step 5: Commit** `feat(moderation): cas de modération`

---

### Task 10: Commandes de modération

**Files:**
- Create: `src/modules/moderation/sanction.ts`, `src/modules/moderation/index.ts`, `src/modules/moderation/commands/{ban,unban,kick,timeout,untimeout,warn,warnings,unwarn,clear}.ts`
- Modify: `src/modules/index.ts`
- Test: `tests/modules/moderation/sanction.test.ts`

**Interfaces:**
- Consumes: `createCase`, `listActiveWarnings`, `deactivateWarning` (Task 9), `checkHierarchy`, `hierarchyMessage`, `COMMAND_ACCESS` (Task 4), `parseDuration`, `formatDuration`, `MAX_TIMEOUT_SECONDS`, `truncate`, `markBotAction` (Task 3), `getGuildConfig` (Task 2), `UserError` (Task 5).
- `sanction.ts` — cœur testable, sans discord.js :
  ```ts
  type SanctionPlan = {
    guildId: string; type: CaseType; targetId: string; moderatorId: string;
    reason: string | null; durationSeconds?: number | null;
    hierarchy: HierarchyInput | null;      // null pour unban et pour une cible absente du serveur (ban par ID)
    dmOnSanction: boolean;
  };
  type SanctionEffects = {
    sendDm(text: string): Promise<void>;   // peut rejeter (MP fermés)
    apply(auditReason: string): Promise<void>;
    logCase(c: ModCase): Promise<void>;    // salon des sanctions ; peut être no-op
  };
  runSanction(db: Db, plan: SanctionPlan, effects: SanctionEffects): Promise<ModCase>
  ```
  Ordre : hiérarchie (échec → `UserError(hierarchyMessage)`, rien d'autre) → MP si `dmOnSanction` et type ∈ {ban, kick, timeout, warn} (rejet avalé) → `apply(truncate(reason ?? 'No reason provided', 512))` (rejet → propagé, **pas de cas créé**) → `createCase` → `markBotAction` pour ban/unban/kick → `logCase` (rejet avalé). Renvoie le cas.
- `sanctionDmText(type: CaseType, serverName: string, reason: string | null, durationSeconds?: number | null): string` — ex. « You have been banned from **Server**. Reason: … » ; timeout inclut `formatDuration`.
- `caseEmbed(c: ModCase): EmbedBuilder` — titre « Case #N — <Type> » (Ban, Unban, Kick, Timeout, Untimeout, Warn, Unwarn, Clear), champs Member / Moderator / Reason (tronquée 1024) / Duration si présente.
- Commandes (options §7.0) : chaque fichier construit `SanctionPlan` + `SanctionEffects` depuis l'interaction et répond en éphémère « Case #N: <member> has been <action>. »
  - Cible absente du serveur : `ban` → `hierarchy: null`, ban par ID ; `unban` → vérifie que l'ID est banni sinon « This user is not banned. » ; `kick`/`timeout`/`warn`/`untimeout` → `UserError("This member is not in the server.")`.
  - Avant `apply`, vérifier que le bot a la permission native ; sinon `UserError('I am missing the « … » permission.')`.
  - `timeout` : `parseDuration` ; `null` → « Invalid duration (e.g. 10m, 2h, 1d). » ; > `MAX_TIMEOUT_SECONDS` → « Maximum duration is 28 days. »
  - `warnings` : liste éphémère « #N — date — reason » ou « No active warnings. » ; `unwarn case:` → crée un cas `unwarn`.
  - `clear amount:(1-100) member?` : `bulkDelete(…, true)` (filtre les messages > 14 j), un seul cas `clear` (`targetId` = membre ou `null`, raison « N messages deleted »), réponse avec le nombre réellement supprimé.

- [ ] **Step 1: Tests qui échouent** sur `runSanction` (effets = `vi.fn()`) :

```ts
it('échec de hiérarchie : aucun MP, aucune application, aucun cas', async () => {
  await expect(runSanction(db, { ...plan, hierarchy: { ...h, targetTopPosition: 99 } }, fx)).rejects.toThrow('This member has a role equal to or higher than yours.');
  expect(fx.sendDm).not.toHaveBeenCalled(); expect(fx.apply).not.toHaveBeenCalled();
  expect(listActiveWarnings(db, 'g1', 't')).toEqual([]);
});
it('bot trop bas : message dédié, rien appliqué', async () => { /* botTopPosition ≤ target → 'My role is too low…' */ });
it('MP fermés : la sanction et le cas existent quand même', async () => {
  fx.sendDm.mockRejectedValue(new Error('Cannot send messages to this user'));
  const c = await runSanction(db, { ...plan, type: 'ban' }, fx);
  expect(fx.apply).toHaveBeenCalled(); expect(c.caseNumber).toBe(1);
});
it("le MP part avant l'application", async () => { /* ordre des appels : sendDm puis apply */ });
it("pas de MP si dmOnSanction est faux", async () => {});
it("échec de l'application (API) : pas de cas", async () => {
  fx.apply.mockRejectedValue(new Error('Missing Permissions'));
  await expect(runSanction(db, plan, fx)).rejects.toThrow();
  expect(createCase(db, { guildId: 'g1', type: 'warn', targetId: 't', moderatorId: 'm' }).caseNumber).toBe(1);
});
it('raison de 2000 caractères tronquée à 512 pour l’audit log', async () => {
  await runSanction(db, { ...plan, reason: 'x'.repeat(2000) }, fx);
  expect(fx.apply.mock.calls[0][0]).toHaveLength(512);
});
it('ban par ID sans hiérarchie (cible absente)', async () => { /* hierarchy: null → apply appelé */ });
it('marque les bans faits par le bot', async () => { /* après ban, consumeBotAction('g1','t','ban') === numéro du cas */ });
it("un échec d'envoi dans le salon des sanctions n'annule rien", async () => {});
```

  Plus `sanctionDmText('timeout', 'S', null, 600)` contient « 10m » et « No reason provided ».
- [ ] **Step 2: `npm test` → FAIL**
- [ ] **Step 3: Implémenter `sanction.ts`**
- [ ] **Step 4: `npm test` → PASS**
- [ ] **Step 5: Implémenter les 9 commandes et le module ; `npm run build` OK**
- [ ] **Step 6: Vérification manuelle** (serveur de test, deux comptes) : chaque commande ; un rôle modérateur peut `/warn` mais pas `/ban` ; sanctionner un rôle supérieur est refusé ; MP reçu avant le ban ; `/warnings` puis `/unwarn` ; `/clear 10`.
- [ ] **Step 7: Commit** `feat(moderation): commandes de modération à deux niveaux`

---

### Task 11: Module logs

**Files:**
- Create: `src/modules/logs/index.ts`, `src/modules/logs/format.ts`
- Modify: `src/modules/index.ts`
- Test: `tests/modules/logs/format.test.ts`

**Interfaces:**
- Consumes: `getGuildConfig` (Task 2), `consumeBotAction` (Task 3), `truncate` (Task 3), `infoEmbed`/`COLORS` (Task 5).
- `format.ts` — fonctions pures renvoyant `EmbedBuilder` :
  `messageDeleted(m: { authorTag: string | null; authorId: string | null; channelId: string; content: string | null; attachmentCount: number })` — contenu `null` → « unknown content », auteur `null` → « unknown » ; contenu tronqué à 1024.
  `messageEdited(m: { authorTag; authorId; channelId; url: string; before: string | null; after: string })`.
  `memberJoined(u: { tag; id; createdAt: Date }, now: Date)` — affiche l'âge du compte (« account created 3d ago »).
  `memberLeft(u: { tag; id; roleIds: string[] })`.
  `banChanged(kind: 'ban' | 'unban', u: { tag; id }, viaBotCase: number | null)` — si `viaBotCase` : description courte « via the bot, case #N ».
  `roleChanged(kind: 'create' | 'delete' | 'update', r: { name; id }, changes: string[])`, `channelChanged(kind, c: { name; id }, changes: string[])`, `memberRolesChanged(u, added: string[], removed: string[])`, `nicknameChanged(u, before: string | null, after: string | null)`.
- `index.ts` : écouteurs `messageDelete`, `messageUpdate` (ignorer si contenu identique, ex. embed ajouté), `guildMemberAdd`, `guildMemberRemove`, `guildBanAdd`, `guildBanRemove` (avec `consumeBotAction`), `roleCreate/Delete/Update`, `channelCreate/Delete/Update`, `guildMemberUpdate` (rôles + pseudo). Rien si `logChannelId` absent. Messages d'auteurs bots ignorés.

- [ ] **Step 1: Tests qui échouent**

```ts
expect(messageDeleted({ authorTag: null, authorId: null, channelId: 'c', content: null, attachmentCount: 0 }).toJSON().description).toContain('unknown content');
const long = messageDeleted({ authorTag: 'a', authorId: '1', channelId: 'c', content: 'x'.repeat(4000), attachmentCount: 0 }).toJSON();
expect(JSON.stringify(long).length).toBeLessThan(6000); // aucun champ ne dépasse les limites Discord
expect(banChanged('ban', { tag: 'a', id: '1' }, 12).toJSON().description).toContain('case #12');
expect(memberJoined({ tag: 'a', id: '1', createdAt: new Date('2026-12-07') }, new Date('2026-12-10')).toJSON().description).toContain('3d');
```

- [ ] **Step 2: `npm test` → FAIL**
- [ ] **Step 3: Implémenter `format.ts` puis `index.ts`**
- [ ] **Step 4: `npm test` → PASS ; build OK**
- [ ] **Step 5: Vérification manuelle** : supprimer/éditer un message, redémarrer le bot puis supprimer un ancien message (→ « unknown content »), arrivée/départ, ban via le bot (→ log court « case #N ») et ban manuel (→ log complet), rôles, salons, pseudo.
- [ ] **Step 6: Commit** `feat(logs): logs du serveur`

---

### Task 12: Module signalement

**Files:**
- Create: `src/modules/report/index.ts`
- Modify: `src/modules/index.ts`
- Test: `tests/modules/report/report.test.ts`

**Interfaces:**
- Consumes: `createCooldown` (Task 3), `getGuildConfig` (Task 2), `truncate`, embeds.
- `reportCooldown = createCooldown(60_000)` exporté ; clé `guildId:userId`.
- `buildReportEmbed(r: { reporterId: string; targetId: string; reason: string; messageUrl?: string; messageContent?: string | null }): EmbedBuilder` exporté.
- `/report member reason` et menu contextuel message « Report message » (ouvre un modal demandant la raison, préfixe de composant `report`).
- Sans `reportChannelId` → éphémère « Reports are not enabled on this server. » ; cooldown actif → « Please wait N s before sending another report. » ; sinon embed dans le salon + éphémère « Report sent, thank you. »
- On ne peut pas se signaler soi-même ni signaler un bot (« You can't report this member. »).

- [ ] **Step 1: Tests qui échouent** sur `buildReportEmbed` (contient le lien du message s'il est fourni, contenu tronqué à 1024, raison présente) et sur `reportCooldown` (second signalement dans la minute refusé, autre serveur autorisé).
- [ ] **Step 2: `npm test` → FAIL**
- [ ] **Step 3: Implémenter**
- [ ] **Step 4: `npm test` → PASS ; build et lint OK**
- [ ] **Step 5: Vérification manuelle** : `/report`, clic droit « Report message », cooldown, salon non configuré.
- [ ] **Step 6: Commit** `feat(report): signalements`

---

## Après ce plan

Une pull request `feat: socle + modération` vers `main`. Les étapes 3 à 16 de la §9 de la conception auront chacune leur propre plan, écrit au moment de les construire.
