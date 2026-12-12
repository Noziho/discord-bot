# Protection — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Protection du serveur : anti-raid (plus de 10 arrivées en 10 s → mode raid 10 min, nouveaux arrivants exclus temporairement ou expulsés, alerte au staff ; option : expulser les comptes trop récents), blocage des bots ajoutés par quelqu'un hors de la liste de confiance, anti-nuke (trop de suppressions de salons/rôles ou de bans en 1 min par une même personne → retrait de ses rôles + alerte au propriétaire), liste de confiance gérée par le propriétaire — étape 11 de la §9 de la conception.

**Architecture:** Tout vit dans `src/modules/protection` : `store.ts` (une ligne de config par serveur), `rules.ts` (logique pure : détection de raid, compteurs anti-nuke, âge du compte, textes), `enforce.ts` (la partie Discord), `commands.ts` (`/protection`), `events.ts`, `index.ts`. **Qui a fait quoi** se lit dans l'événement `guildAuditLogEntryCreate` (intent `GuildModeration`, déjà actif ; le bot doit avoir « Voir les logs du serveur ») : `BotAdd`, `ChannelDelete`, `RoleDelete`, `MemberBanAdd` donnent l'auteur (`executorId`) et la cible. Le mode raid et les compteurs vivent en mémoire.

**Tech Stack:** Node ≥ 22, TypeScript strict ESM (imports relatifs en `.js`), discord.js 14.28, better-sqlite3 + drizzle (migration via `npm run db:generate`, jamais écrite à la main), Vitest, Biome. Aucune nouvelle dépendance.

**Spec:** `docs/superpowers/specs/2026-12-10-bot-discord-design.md` (§7.0, §7.13, §11 « Anti-nuke »)

## Global Constraints

- **Tout en anglais** : commandes, options, réponses, embeds, MP, logs console, commentaires, tests. Seul le README est en français.
- Commandes de la §7.0 : `/protection antiraid|antinuke|botblock|trust add|trust remove` (+ `view`, voir Task 3). `setContexts(InteractionContextType.Guild)`, pas de `setDefaultMemberPermissions`. `COMMAND_ACCESS.protection` → `{ level: 'admin', native: PermissionFlagsBits.ManageGuild }`.
- **Réservé au propriétaire** (vérifié dans le code, `guild.ownerId === user.id`) : `trust add|remove` (spec) **et** `antinuke`, `botblock` (sinon un admin malveillant coupe l'anti-nuke avant de tout casser). Refus : `UserError('Only the server owner can change this.')`.
- **Tout est désactivé par défaut.**
- **Anti-raid (spec)** : **plus de 10 arrivées en 10 s** (la 11e déclenche) → mode raid pendant **10 min** ; action au choix `timeout` (défaut) ou `kick`. **Valeur retenue** : timeout de **1 h**. L'action s'applique aux arrivées pendant le mode raid **et** aux 11 arrivées de la fenêtre qui l'a déclenché. Une seule alerte par mode raid, dans le salon des sanctions, qui mentionne les rôles modérateur et admin du bot (`allowedMentions: { roles: [...] }`, rien d'autre).
- **Âge minimum du compte (option)** : `min_account_age` en jours, **0 = désactivé**, 1–365 ; un compte plus jeune est expulsé à l'arrivée (même hors mode raid), un embed par expulsion dans le salon des sanctions.
- **Blocage des bots** : un bot ajouté (`AuditLogEvent.BotAdd`) par quelqu'un qui n'est ni le propriétaire ni dans la liste de confiance est expulsé, avec un embed dans le salon des sanctions.
- **Anti-nuke (spec)** : par auteur, sur **1 minute glissante** : **plus de 3** suppressions de salons, **plus de 3** suppressions de rôles ou **plus de 5** bans → action. Jamais pour le propriétaire, la liste de confiance ou le bot lui-même. **Action (§11)** : retirer tous les rôles que le bot peut retirer (pas `@everyone`, pas les rôles gérés, seulement sous le rôle le plus haut du bot) ; si l'auteur est un **bot**, l'expulser à la place. Alerte au propriétaire **en MP** et dans le salon des sanctions. Après une action, les compteurs de cet auteur sont remis à zéro.
- **Liste de confiance** : au plus **25** membres.
- Pas de cas de modération pour ces actions automatiques (seulement des embeds) ; motif d'audit Discord : `Protection: <raison>`.
- Mentions : seule l'alerte de raid mentionne (les rôles staff) ; tout le reste `{ parse: [] }`.
- Réponses de commande éphémères ; erreurs attendues = `UserError` ; erreurs d'API → `mapApiError`. Un événement ne lance jamais d'erreur : échec → `ctx.logger.warn`.
- Les modules n'importent que `src/core` et `src/db`. `npm ci` dépend de `.npmrc` (`ignore-scripts=true`).

## Review Focus

1. **Le propriétaire ou un membre de confiance supprime 5 salons** → rien ne se passe ; un admin non fiable qui en supprime 4 → ses rôles sont retirés, une seule fois. (Task 2 `createNukeTracker` ; Task 4.)
2. **Un admin non propriétaire tente de couper l'anti-nuke ou le blocage des bots** → refusé. (Task 3.)
3. **Raid de 30 arrivées** → une seule alerte, les 30 comptes traités (y compris les 11 du déclenchement), le mode raid s'arrête 10 min après le déclenchement. (Task 2 `createRaidTracker` ; Task 4.)
4. **Le bot n'a pas la permission ou un rôle trop bas** (« Voir les logs du serveur », « Gérer les rôles », rôle sous celui de l'auteur) → pas de plantage, l'alerte dit ce qui n'a pas pu être fait, avertissement en console. (Task 4.)
5. **Un bot ajouté par le propriétaire ou un membre de confiance** → il reste ; le bot lui-même n'est jamais concerné. (Task 4.)

---

## File Structure

```
src/db/schema.ts                         + protectionConfig
drizzle/0011_*.sql                       migration générée
src/modules/protection/store.ts          accès BDD
src/modules/protection/rules.ts          logique pure
src/modules/protection/enforce.ts        anti-raid, blocage des bots, anti-nuke (Discord)
src/modules/protection/commands.ts       /protection
src/modules/protection/events.ts         guildMemberAdd, guildAuditLogEntryCreate
src/modules/protection/index.ts          protectionModule
src/core/permissions.ts                  + protection
src/modules/index.ts                     + protectionModule
README.md                                section « Protection » + limites
tests/modules/protection/store.test.ts, rules.test.ts
tests/modules/index.test.ts              32 commandes slash
```

---

### Task 1: Table et accès aux données

**Files:**
- Modify: `src/db/schema.ts`, `drizzle/` (généré)
- Create: `src/modules/protection/store.ts`
- Test: `tests/modules/protection/store.test.ts`

**Interfaces:**
- Produces (`schema.ts`) : `protectionConfig` (`protection_config`) : `guildId` text PK ; `antiraidEnabled` boolean défaut false ; `raidAction` text enum `['timeout','kick']` défaut `'timeout'` ; `minAccountAgeDays` integer défaut 0 ; `antinukeEnabled` boolean défaut false ; `botblockEnabled` boolean défaut false ; `trustedIds` text défaut `'[]'` (JSON).
- Produces (`store.ts`) — `type RaidAction = 'timeout' | 'kick'` ; `type ProtectionSettings = { antiraidEnabled: boolean; raidAction: RaidAction; minAccountAgeDays: number; antinukeEnabled: boolean; botblockEnabled: boolean; trustedIds: string[] }` ; `MAX_TRUSTED = 25` :
  - `getProtection(db, guildId): ProtectionSettings` — défauts si aucune ligne, sans écrire ; JSON illisible → `[]`.
  - `updateProtection(db, guildId, patch: Partial<Omit<ProtectionSettings, 'trustedIds'>>): ProtectionSettings` — upsert qui ne touche que les champs donnés.
  - `addTrusted(db, guildId, userId): boolean` (false si déjà présent) ; 25 → `UserError('You can trust at most 25 members.')` ; `removeTrusted(db, guildId, userId): boolean`. Lecture + écriture dans une transaction.

- [ ] **Step 1: Tests** (`createDb(':memory:')`) : défauts sur un serveur vierge ; `updateProtection({ antiraidEnabled: true, raidAction: 'kick' })` puis `updateProtection({ minAccountAgeDays: 7 })` → les trois valeurs présentes ; `addTrusted` doublon → false ; 26e → `UserError`, liste toujours à 25 ; `removeTrusted` absent → false ; autre serveur intact ; JSON corrompu → `[]`.
- [ ] **Step 2: Lancer** → échec (module absent).
- [ ] **Step 3: Schéma, `npm run db:generate`, `store.ts`.**
- [ ] **Step 4: `npm test && npm run build && npm run lint`** → tout passe.
- [ ] **Step 5: Commit** `feat(protection): protection storage`

### Task 2: Logique pure

**Files:**
- Create: `src/modules/protection/rules.ts`
- Test: `tests/modules/protection/rules.test.ts`

**Interfaces:**
- Constantes : `RAID_JOINS = 10`, `RAID_WINDOW_MS = 10_000`, `RAID_MODE_MS = 600_000`, `RAID_TIMEOUT_MS = 3_600_000`, `NUKE_WINDOW_MS = 60_000`, `NUKE_LIMITS = { channelDelete: 3, roleDelete: 3, ban: 5 }`.
- `createRaidTracker(): { join(guildId: string, userId: string, now: number): { action: 'none' } | { action: 'start'; userIds: string[] } | { action: 'raid' }; isActive(guildId: string, now: number): boolean }` :
  - hors mode raid : garde les arrivées de moins de 10 s ; à la 11e → mode raid jusqu'à `now + RAID_MODE_MS`, renvoie `start` avec les 11 ids (la fenêtre est vidée) ;
  - en mode raid : `raid` ; quand le mode a expiré, on repart de zéro ;
  - les serveurs sans arrivée récente et hors mode raid sont oubliés (pas de croissance mémoire).
- `type NukeKind = 'channelDelete' | 'roleDelete' | 'ban'`.
- `createNukeTracker(): { record(guildId: string, executorId: string, kind: NukeKind, now: number): boolean }` — vrai quand le nombre d'actions de ce type par cet auteur sur les 60 dernières secondes **dépasse** la limite ; dans ce cas, efface tous les compteurs de cet auteur sur ce serveur ; purge les entrées de plus de 60 s.
- `isTooYoung(createdAt: Date, minDays: number, now: Date): boolean` — false si `minDays === 0`.
- `isExempt(settings: ProtectionSettings, ownerId: string, botId: string, userId: string): boolean` — propriétaire, bot, ou dans `trustedIds`.
- Textes (exacts) :
  - `raidAlertText(roleIds: string[], action: RaidAction, joins: number): string` → `<@&a> <@&b> Raid detected: ${joins} members joined in 10 seconds. Raid mode is on for 10 minutes: new members are ${action === 'timeout' ? 'timed out for 1 hour' : 'kicked'}.` (sans mentions si aucun rôle).
  - `NUKE_LABELS: Record<NukeKind, string>` = `{ channelDelete: 'deleted channels', roleDelete: 'deleted roles', ban: 'banned members' }`.
  - `nukeAlertText(executorId: string, kind: NukeKind, action: 'stripped' | 'kicked', problems: string[]): string` → `Anti-nuke: <@id> ${NUKE_LABELS[kind]} too fast. ${action === 'stripped' ? 'Their roles were removed.' : 'The bot was kicked.'}` puis une ligne par problème.
  - `botBlockText(botId: string, executorId: string, kicked: boolean): string` → `Bot blocked: <@bot> was added by <@exec>, who is not trusted. ${kicked ? 'It was kicked.' : 'I could not kick it.'}`
  - `youngAccountText(userId: string, days: number, kicked: boolean): string` → `<@id> was ${kicked ? 'kicked' : 'not kicked (missing permission)'}: account younger than ${days} day(s).`

- [ ] **Step 1: Tests** : raid — 10 arrivées en 9 s → `none` ; la 11e → `start` avec 11 ids ; la 12e → `raid` ; `isActive` vrai à +599 s, faux à +601 s ; après expiration, 1 arrivée → `none` ; 11 arrivées étalées sur 12 s → jamais `start` ; deux serveurs indépendants. Nuke — 3 suppressions de salons en 60 s → false, la 4e → true, la 5e juste après → false (compteurs remis à zéro) ; 4 suppressions sur 61 s → false ; 5 bans → false, 6e → true ; types indépendants ; auteurs indépendants. `isTooYoung` — 0 jour → false ; compte de 2 j avec minimum 7 → true ; 8 j → false. `isExempt` — propriétaire, bot, membre de confiance → true ; autre → false. Chaque texte avec une valeur exemple (dont `raidAlertText([], …)` sans mention).
- [ ] **Step 2: Lancer** → échec.
- [ ] **Step 3: Écrire `rules.ts`.**
- [ ] **Step 4: Lancer** → tout passe.
- [ ] **Step 5: Commit** `feat(protection): protection rules`

### Task 3: Commande `/protection`

**Files:**
- Create: `src/modules/protection/commands.ts`, `src/modules/protection/index.ts`
- Modify: `src/core/permissions.ts`, `src/modules/index.ts`, `tests/modules/index.test.ts`

**Interfaces:**
- Consumes : store (Task 1).
- Produces : `protectionModule` (`name: 'protection'`, commande ; événements en Task 4).
- Sous-commandes :
  - `antiraid enabled:boolean action?:(timeout|kick) min_account_age?:integer(0–365)` → `Anti-raid ${on ? 'enabled' : 'disabled'}. New members during a raid are ${timed out for 1 hour | kicked}. Minimum account age: ${n === 0 ? 'off' : `${n} day(s)`}.` (niveau admin).
  - `antinuke enabled:boolean` → `Anti-nuke enabled.` / `Anti-nuke disabled.` (propriétaire).
  - `botblock enabled:boolean` → `Bot block enabled.` / `Bot block disabled.` (propriétaire).
  - groupe `trust` : `add member:user` → `<@id> is now trusted.` / `<@id> is already trusted.` ; bot refusé (`'Bots cannot be trusted.'`) ; `remove member:user` → `<@id> is no longer trusted.` / `<@id> was not trusted.` (propriétaire).
  - `view` → embed : chaque protection ✅/❌ avec ses réglages, liste de confiance (mentions, `None` si vide), rappel `The bot needs the View Audit Log, Manage Roles, Kick Members and Moderate Members permissions.` (niveau admin).
- Réponses éphémères, `allowedMentions: { parse: [] }`.

- [ ] **Step 1: Mettre à jour `tests/modules/index.test.ts`** : 32 commandes slash, `protection` présent avec l'accès `admin`/`ManageGuild`. Lancer → échec.
- [ ] **Step 2: Écrire `commands.ts`, `index.ts`, `COMMAND_ACCESS.protection`, l'enregistrement dans `src/modules/index.ts`.**
- [ ] **Step 3: `npm test && npm run build && npm run lint`** → tout passe.
- [ ] **Step 4: Commit** `feat(protection): /protection command`

### Task 4: Application, événements, README

**Files:**
- Create: `src/modules/protection/enforce.ts`, `src/modules/protection/events.ts`
- Modify: `src/modules/protection/index.ts`, `README.md`

**Interfaces:**
- Consumes : tout ce qui précède ; `getGuildConfig` (`modLogChannelId`, `modRoleIds`, `adminRoleIds`).
- Produces : `onMemberJoin(ctx, member): Promise<void>` ; `onAuditEntry(ctx, entry, guild): Promise<void>` — ne lancent jamais d'erreur. Un `createRaidTracker()` et un `createNukeTracker()` au niveau du module.
- `onMemberJoin` :
  1. Ignorer les bots (le blocage des bots passe par le journal d'audit).
  2. Âge du compte : `isTooYoung` → `member.kick('Protection: account too young')` si `member.kickable` ; embed `youngAccountText` ; puis stop.
  3. Anti-raid activé : `raidTracker.join(…)` ; `start` → alerte (`raidAlertText`, `allowedMentions: { roles: [...modRoleIds, ...adminRoleIds] }`) puis l'action sur chacun des ids (`guild.members.fetch` par id, membre parti → ignoré) ; `raid` → l'action sur ce membre. Action : `timeout` → `member.timeout(RAID_TIMEOUT_MS, 'Protection: raid')` si `member.moderatable` ; `kick` → `member.kick('Protection: raid')` si `member.kickable`. Les échecs sont comptés et signalés par un seul `logger.warn` par lot.
- `onAuditEntry` (événement `guildAuditLogEntryCreate`, arguments `(entry, guild)`) :
  - `AuditLogEvent.BotAdd` et blocage activé : la cible est le bot ajouté ; auteur exempté (`isExempt`) → rien ; sinon `kick('Protection: bot added by an untrusted member')`, embed `botBlockText`.
  - `ChannelDelete` / `RoleDelete` / `MemberBanAdd` et anti-nuke activé : auteur exempté → rien ; `nukeTracker.record(…)` vrai → auteur = `guild.members.fetch(executorId)` (parti → alerte seulement) ; auteur bot → `kick` ; sinon retirer les rôles retirables en un appel `member.roles.set(keep, 'Protection: anti-nuke')` où `keep` = les rôles gérés ou au-dessus du bot ; échec ou rien de retirable → problème `Could not remove their roles.` / `Could not kick it.` ; alerte `nukeAlertText` en MP au propriétaire (échec ignoré) et dans le salon des sanctions.
- Tout envoi dans le salon des sanctions : seulement s'il est configuré ; `allowedMentions: { parse: [] }` sauf l'alerte de raid.
- `events.ts` : `guildMemberAdd` → `onMemberJoin` ; `guildAuditLogEntryCreate` → `onAuditEntry` ; chacun dans un `try` → `logger.warn`.
- README (français, **UTF-8**) : section « Protection » (commandes, seuils, actions, liste de confiance, permissions nécessaires : Voir les logs du serveur, Gérer les rôles, Expulser, Exclure temporairement ; rôle du bot à placer au-dessus des rôles à protéger) et dans « Limites connues » :
  - le mode raid et les compteurs anti-nuke sont en mémoire : remis à zéro au redémarrage ;
  - un ban fait avec `/ban` du bot compte pour le bot, pas pour le modérateur, donc n'entre pas dans l'anti-nuke ;
  - l'anti-nuke ne peut pas retirer un rôle placé au-dessus de celui du bot ;
  - ce qui a été supprimé avant la réaction n'est pas restauré (les sauvegardes arrivent à l'étape 12).

- [ ] **Step 1: Écrire `enforce.ts` et `events.ts`, brancher les événements dans `index.ts`.**
- [ ] **Step 2: README.** Vérifier : `file README.md` → UTF-8.
- [ ] **Step 3: `npm test && npm run build && npm run lint`** → tout passe.
- [ ] **Step 4: Commit** `feat(protection): enforcement, events and README`
