# Giveaways — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giveaways : un modérateur lance un concours (prix, durée, nombre de gagnants, salon, rôle ou niveau requis) ; les membres participent avec un bouton (re-clic = se retirer) et voient le nombre de participants ; le tirage se fait tout seul à l'heure prévue, même après un redémarrage, et annonce les gagnants ; `/giveaway end|reroll|list|cancel` — étape 9 de la §9 de la conception.

**Architecture:** Tout vit dans `src/modules/giveaways` : `store.ts` (accès BDD), `rules.ts` (règles et rendus purs : tirage, conditions, embed, annonces), `run.ts` (participation, fin, reroll, annulation : la partie Discord), `commands.ts` (`/giveaway`), `events.ts` (nettoyage), `index.ts`. La fin automatique passe par le **planificateur persistant** (`ctx.scheduler`, tâche `giveaway:end`) : il faut donc un moyen pour un module d'enregistrer son gestionnaire de tâche au démarrage ; ce plan ajoute un crochet `setup(ctx)` aux modules, appelé avant `scheduler.start()`. La fin passe de `open` à `ended` par une mise à jour conditionnelle : la fin automatique et `/giveaway end` simultanés ne tirent qu'une fois. Le niveau d'un membre se lit avec `getXp` (`src/db/levels.ts`) + `levelFromXp` (`src/core/level-math.ts`).

**Tech Stack:** Node ≥ 22, TypeScript strict ESM (imports relatifs en `.js`), discord.js 14.28, better-sqlite3 + drizzle (migration via `npm run db:generate`, jamais écrite à la main), Vitest, Biome. Aucune nouvelle dépendance.

**Spec:** `docs/superpowers/specs/2026-12-10-bot-discord-design.md` (§7.0, §7.11, ligne « Tâches planifiées » de la §5)

## Global Constraints

- **Tout en anglais** : commandes, options, réponses, embeds, boutons, annonces, logs console, commentaires, tests. Seul le README est en français.
- Commandes de la §7.0 : `/giveaway start|end|reroll|list|cancel` — options `prize`, `duration`, `winners`, `channel`, `required_role`, `required_level`.
- Commandes : `setContexts(InteractionContextType.Guild)`, pas de `setDefaultMemberPermissions`. `COMMAND_ACCESS.giveaway` → `{ level: 'moderator' }` (« Réservé au niveau modérateur ») ; participer (bouton) est ouvert à tous.
- **Valeurs retenues** : prix 1–200 caractères ; durée lue par `parseDuration` (`src/core/duration.ts`, ex. `30m`, `2h`, `1d12h`) entre **1 minute** et **60 jours** ; gagnants 1–**20** (défaut 1) ; niveau requis 1–1000 ; au plus **25** giveaways en cours par serveur.
- **Survit aux redémarrages** : la fin est une tâche du planificateur persistant (`giveaway:end`, payload `{ giveawayId }`) ; le planificateur exécute chaque tâche **une seule fois** et abandonne une tâche après 60 s — la fin doit donc tenir largement dans ce délai et ne jamais relancer d'erreur.
- **Tirage** : uniquement parmi les participants **encore sur le serveur** et qui **remplissent encore** les conditions (rôle, niveau) au moment du tirage ; jamais deux fois la même personne ; s'il y a moins de participants valides que de gagnants, tous gagnent.
- Mentions : l'annonce des gagnants mentionne **seulement** les gagnants (`allowedMentions: { users: winnerIds }`) ; tout autre message → `{ parse: [] }`. Jamais `@everyone`, jamais le rôle requis.
- Réponses de commande et messages d'erreur : éphémères ; erreurs attendues = `UserError` ; erreurs d'API → `mapApiError`. Un événement ou une tâche ne lance jamais d'erreur : échec → `ctx.logger.warn`.
- Les modules n'importent que `src/core` et `src/db`.
- `npm ci` dépend de `.npmrc` (`ignore-scripts=true`) ; ne pas le retirer.

## Review Focus

1. **Redémarrage du bot avant la fin** → le giveaway se termine quand même à l'heure (ou dès le redémarrage s'il est en retard), une seule fois. (Task 3 `setup` avant `scheduler.start()` ; Task 4 gestionnaire `giveaway:end`.)
2. **Fin automatique et `/giveaway end` en même temps** (ou deux `/giveaway end`) → un seul tirage, une seule annonce ; l'autre reçoit `This giveaway has already ended.` (Task 1 `finishGiveaway` ; Task 4.)
3. **Gagnant tiré qui a quitté le serveur ou perdu le rôle requis** → il n'est pas tiré ; si plus personne n'est valide, l'annonce dit `No valid entries, so nobody won **<prize>**.` (Task 2 `pickWinners` ; Task 4.)
4. **Message du giveaway ou son salon supprimé** → le giveaway passe à `cancelled` et sa tâche est annulée ; aucune annonce dans le vide. (Task 1 `cancelByMessage`/`cancelByChannel` ; Task 4 événements.)
5. **Clics rapides sur « Enter »** (double clic, entrer/sortir) → l'état final correspond au dernier clic, le compteur est juste, jamais de doublon. (Task 1 `toggleEntry` ; Task 3.)

---

## File Structure

```
src/core/module.ts                    + Module.setup?(ctx)
src/core/registry.ts                  + Registry.setup(ctx)
src/index.ts                          registry.setup(ctx) avant scheduler.start()
src/db/schema.ts                      + giveaway, giveawayEntry
drizzle/0009_*.sql                    migration générée
src/modules/giveaways/store.ts        accès BDD
src/modules/giveaways/rules.ts        règles et rendus purs
src/modules/giveaways/run.ts          participation, fin, reroll, annulation
src/modules/giveaways/commands.ts     /giveaway
src/modules/giveaways/events.ts       nettoyage
src/modules/giveaways/index.ts        giveawaysModule (préfixe `giveaway`, setup)
src/core/permissions.ts               + giveaway
src/modules/index.ts                  + giveawaysModule
README.md                             section « Giveaways » + limites
tests/core/registry.test.ts           + setup
tests/modules/giveaways/store.test.ts, rules.test.ts
tests/modules/index.test.ts           30 commandes slash
```

---

### Task 1: Tables et accès aux données

**Files:**
- Modify: `src/db/schema.ts`, `drizzle/` (généré)
- Create: `src/modules/giveaways/store.ts`
- Test: `tests/modules/giveaways/store.test.ts`

**Interfaces:**
- Produces (`schema.ts`), `guildId` text non nul, `createdAt` timestamp `$defaultFn` comme les autres tables :
  - `giveaway` (`giveaway`) : `id` PK auto ; `channelId` text non nul ; `messageId` text nullable ; `hostId` text non nul ; `prize` text non nul ; `winnerCount` integer non nul ; `endsAt` timestamp non nul ; `requiredRoleId` text nullable ; `requiredLevel` integer nullable ; `status` text enum `['open','ended','cancelled']` défaut `'open'` ; `taskId` integer nullable ; `winnerIds` text non nul défaut `'[]'` (JSON) ; index `(guildId, status)` ; index unique `(messageId)` ; index `(channelId)`.
  - `giveawayEntry` (`giveaway_entry`) : `giveawayId` integer non nul ; `userId` text non nul ; clé primaire `(giveawayId, userId)`.
- Produces (`store.ts`) — type `Giveaway = { id; guildId; channelId; messageId: string | null; hostId; prize; winnerCount; endsAt: Date; requiredRoleId: string | null; requiredLevel: number | null; status: 'open' | 'ended' | 'cancelled'; taskId: number | null; winnerIds: string[] }` ; constante `MAX_ACTIVE = 25` :
  - `createGiveaway(db, input: Omit<Giveaway, 'id' | 'messageId' | 'status' | 'taskId' | 'winnerIds'>): Giveaway` — 25 `open` déjà sur ce serveur → `UserError('You can have at most 25 running giveaways.')`.
  - `attachGiveaway(db, id, messageId, taskId): void` ; `deleteGiveaway(db, id): void` (annulation si l'envoi échoue ; supprime aussi ses participations).
  - `getGiveaway(db, guildId, id): Giveaway | null` ; `listOpen(db, guildId): Giveaway[]` (tri par `endsAt`).
  - `toggleEntry(db, giveawayId, userId): { joined: boolean; count: number }` — **une transaction** : présent → retiré, sinon ajouté ; renvoie le nouvel état et le nombre de participants.
  - `entryCount(db, giveawayId): number` ; `listEntries(db, giveawayId): string[]`.
  - `finishGiveaway(db, id, winnerIds: string[]): boolean` — `open` → `ended` avec `winnerIds` ; false si plus `open`.
  - `addWinners(db, id, winnerIds: string[]): string[]` — pour le reroll : ajoute à la liste (sans doublon), renvoie la liste complète.
  - `cancelGiveaway(db, id): Giveaway | null` — `open` → `cancelled` ; renvoie la ligne (pour annuler sa tâche) ou null si plus `open`.
  - `cancelByMessage(db, messageId): Giveaway | null` ; `cancelByChannel(db, channelId): Giveaway[]` (seulement les `open`).

- [ ] **Step 1: Écrire les tests** (`createDb(':memory:')` comme `tests/modules/applications/store.test.ts`) :
  - `toggleEntry` : 1ᵉʳ appel `{ joined: true, count: 1 }`, 2ᵉ du même membre `{ joined: false, count: 0 }` ; deux membres → `count: 2` ; jamais de doublon dans `listEntries`.
  - `finishGiveaway` deux fois → `true` puis `false`, `winnerIds` = ceux du 1ᵉʳ appel ; `cancelGiveaway` d'un giveaway terminé → null ; `finishGiveaway` d'un annulé → false.
  - 26ᵉ giveaway `open` sur un serveur → erreur exacte ; un terminé ne compte pas ; un autre serveur ne compte pas.
  - `getGiveaway` d'un autre serveur → null ; `listOpen` ne renvoie que les `open`, triés par `endsAt`.
  - `addWinners(['a'])` puis `addWinners(['a','b'])` → `['a','b']`.
  - `cancelByMessage` → la ligne puis null ; `cancelByChannel` n'annule que les `open` de ce salon.
  - `deleteGiveaway` supprime aussi les participations.
- [ ] **Step 2:** `npx vitest run tests/modules/giveaways/store.test.ts` → FAIL.
- [ ] **Step 3:** Tables dans `schema.ts`, `npm run db:generate`, puis `store.ts`.
- [ ] **Step 4:** `npm test && npm run build && npm run lint` → vert, 0 avertissement.
- [ ] **Step 5: Commit** — `feat(giveaways): giveaway storage`

---

### Task 2: Règles et rendus purs

**Files:**
- Create: `src/modules/giveaways/rules.ts`
- Test: `tests/modules/giveaways/rules.test.ts`

**Interfaces:**
- Consumes : `Giveaway` (Task 1) ; `parseDuration`, `formatDuration` (`src/core/duration.ts`) ; `COLORS` (`src/core/embeds.ts`).
- Produces :
  - Constantes `MIN_DURATION_S = 60`, `MAX_DURATION_S = 5_184_000` (60 jours), `MAX_WINNERS = 20`, `PRIZE_MAX = 200`, `MAX_LEVEL = 1000`.
  - `parseGiveawayDuration(input: string): number` — secondes ; illisible → `UserError('Use a duration like 30m, 2h or 1d12h.')` ; hors bornes → `UserError('A giveaway lasts between 1 minute and 60 days.')`.
  - `entryProblem(member: { roleIds: string[]; level: number }, g: Pick<Giveaway, 'requiredRoleId' | 'requiredLevel'>): string | null` — rôle manquant → `` `You need the <@&${id}> role to enter.` `` ; niveau trop bas → `` `You need to be level ${n} to enter.` `` ; sinon null (rôle vérifié en premier).
  - `pickWinners(candidates: string[], count: number, random: () => number = Math.random): string[]` — tirage sans remise (Fisher–Yates partiel), sans doublon même si `candidates` en contient ; `count` ≥ taille → tous (dans un ordre mélangé).
  - `giveawayMessage(g: Giveaway, count: number)` → `{ embeds, components }` :
    - `open` : couleur `COLORS.info`, titre = prix, description : `Click the button below to enter!`, `Ends <t:X:R> (<t:X:f>)`, `Winners: N`, `Hosted by <@host>`, et si besoin `Required role: <@&id>` / `Required level: N` ; champ `Entries` = count ; pied `Giveaway #<id>` ; bouton vert `Enter` (`giveaway:enter:<id>`).
    - `ended` : couleur `COLORS.success`, description `Ended <t:X:R>`, `Winners: <@a>, <@b>` ou `Winners: none`, `Hosted by <@host>` ; champ `Entries` ; bouton `Enter` **désactivé**.
    - `cancelled` : couleur `COLORS.error`, description `This giveaway was cancelled.` ; aucun bouton.
  - `winnersAnnouncement(prize: string, winnerIds: string[]): string` — `` `Congratulations <@a>, <@b>! You won **${prize}**.` `` ; liste vide → `` `No valid entries, so nobody won **${prize}**.` ``.
  - `rerollAnnouncement(prize: string, winnerIds: string[]): string` — `` `New winner: <@a>! You won **${prize}**.` `` (`New winners:` au pluriel) ; vide → `'No other valid entries to reroll.'`.

- [ ] **Step 1: Écrire les tests** :
  - `parseGiveawayDuration('2h')` = 7200 ; `'30s'` → erreur de bornes exacte ; `'61d'` → erreur de bornes ; `'abc'` → erreur de format exacte.
  - `entryProblem` : rôle manquant → phrase exacte ; niveau 4 pour 5 requis → phrase exacte ; les deux manquants → la phrase du rôle ; tout bon / aucune condition → null.
  - `pickWinners` avec un `random` factice : 3 parmi 10 → 3 distincts, tous dans la liste ; 5 parmi 2 → les 2 ; candidats `['a','a','b']`, 2 → `a` et `b` ; liste vide → `[]` ; même `random` → même résultat.
  - `giveawayMessage` : `open` → bouton `giveaway:enter:7` actif, `Entries` = `'3'`, lignes de conditions présentes seulement si définies ; `ended` → bouton désactivé et `Winners: <@a>, <@b>` ; `cancelled` → aucun composant.
  - `winnersAnnouncement` / `rerollAnnouncement` : phrases exactes, singulier et pluriel, liste vide.
- [ ] **Step 2:** test → FAIL. **Step 3:** écrire `rules.ts`. **Step 4:** test → PASS, `npm run lint` → 0.
- [ ] **Step 5: Commit** — `feat(giveaways): giveaway rules`

---

### Task 3: Crochet `setup`, `/giveaway start|list` et participation

**Files:**
- Modify: `src/core/module.ts`, `src/core/registry.ts`, `src/index.ts`, `src/core/permissions.ts` (+ `giveaway`), `src/modules/index.ts`, `tests/core/registry.test.ts`, `tests/modules/index.test.ts`
- Create: `src/modules/giveaways/run.ts`, `src/modules/giveaways/commands.ts`, `src/modules/giveaways/index.ts`

**Interfaces:**
- Produces (core) :
  - `Module.setup?: (ctx: BotContext) => void` ; `Registry.setup(ctx: BotContext): void` — appelle `setup` de chaque module, dans l'ordre ; une erreur d'un module est journalisée (`logger.error`) et n'empêche pas les autres.
  - `src/index.ts` : `registry.setup(ctx)` **avant** `client.login` (donc avant `scheduler.start()` dans `clientReady`).
- Produces (`run.ts`) :
  - `memberLevel(db, guildId, userId): number` — `levelFromXp(getXp(...)).level`.
  - `enterGiveaway(i: ButtonInteraction, ctx, giveawayId: number)` (bouton `giveaway:enter:<id>`) : `inCachedGuild` sinon ignorer ; `getGiveaway(i.guildId, id)` absent ou pas `open` → `UserError('This giveaway has ended.')` ; `endsAt` passé → même message ; si le membre n'est **pas** déjà inscrit, `entryProblem` → `UserError(problème)` ; `toggleEntry` ; `i.update(giveawayMessage(g, count))` puis `followUp` éphémère `'You entered the giveaway. Good luck!'` / `'You left the giveaway.'` (se retirer reste toujours possible).
- Produces (`index.ts`) : `giveawaysModule: Module` (`name: 'giveaways'`, `commands: [giveawayCommand]`, `components: [{ prefix: 'giveaway', … }]`, `setup` vide pour l'instant — la Task 4 y enregistre `giveaway:end`).

**`/giveaway`** (accès `giveaway`, réponses éphémères) — cette tâche fait `start` et `list` :

| Sous-commande | Options | Effet |
|---|---|---|
| `start` | `prize` (1–200), `duration` (texte), `winners?` (1–20, défaut 1), `channel?` (texte/annonces, défaut : salon courant), `required_role?`, `required_level?` (1–1000) | `parseGiveawayDuration` ; `required_role` = `@everyone` → `'Pick a real role, not @everyone.'` ; le bot doit voir, écrire et intégrer des liens dans le salon (`"I can't send messages in that channel."`) ; `createGiveaway` ; `deferReply` ; envoi de `giveawayMessage(g, 0)` (`{ parse: [] }`) ; `taskId = ctx.scheduler.schedule('giveaway:end', guildId, endsAt, { giveawayId })` ; `attachGiveaway` ; échec d'envoi → `deleteGiveaway` puis `mapApiError` ; réponse `` `Giveaway #${id} started in <#channel>.` `` |
| `list` | — | une ligne par giveaway en cours : `` `#${id} — ${prize} — <#channel> — ends <t:X:R> — N entries` `` ; aucun → `'No giveaways running.'` |

- [ ] **Step 1: Écrire les tests** : `tests/core/registry.test.ts` — `setup` appelle chaque module une fois avec le `ctx`, dans l'ordre, et un module qui lance une erreur n'empêche pas le suivant ; `tests/modules/index.test.ts` — `giveaway` présent, **30** commandes slash, `COMMAND_ACCESS.giveaway` = `{ level: 'moderator' }` → FAIL.
- [ ] **Step 2:** Crochet `setup` (core + `index.ts`), puis `run.ts` (`memberLevel`, `enterGiveaway`), `commands.ts` (`start`, `list`), `index.ts`.
- [ ] **Step 3:** `npm test && npm run build && npm run lint` → vert, 0 avertissement.
- [ ] **Step 4: Commit** — `feat(giveaways): start, list and entering`

---

### Task 4: Fin, reroll, annulation, événements, README

**Files:**
- Modify: `src/modules/giveaways/run.ts`, `src/modules/giveaways/commands.ts`, `src/modules/giveaways/index.ts`, `README.md`
- Create: `src/modules/giveaways/events.ts`

**Interfaces:**
- Consumes : Tasks 1–3.
- Produces (`run.ts`) :
  - `validCandidates(guild: Guild, db, g: Giveaway, exclude: string[] = []): Promise<string[]>` — participants (`listEntries`) moins `exclude`, récupérés par paquets de 100 avec `guild.members.fetch({ user: ids })` ; garde ceux encore présents, qui ne sont pas des bots et pour qui `entryProblem` (rôles actuels, `memberLevel`) est null.
  - `endGiveaway(ctx, guildId: string, giveawayId: number): Promise<'ended' | 'not-open'>` — ne lance jamais : giveaway absent ou pas `open` → `'not-open'` ; serveur introuvable → `finishGiveaway(id, [])` et `logger.warn` ; sinon `pickWinners(validCandidates, winnerCount)` → `finishGiveaway` (faux → `'not-open'`) ; puis, chacun protégé (échec → `logger.warn`) : message du giveaway modifié (`giveawayMessage` état `ended`) ; annonce dans le salon `winnersAnnouncement` avec `allowedMentions: { users: winnerIds }` en réponse au message du giveaway.
  - Gestionnaire de tâche : `setup(ctx)` → `ctx.scheduler.on('giveaway:end', async (task) => { await endGiveaway(ctx, task.guildId, payload.giveawayId) })` (payload validé : entier positif, sinon `logger.warn` et retour).

**`/giveaway`** — cette tâche ajoute (`id` = numéro `#` du giveaway, entier ≥ 1 ; inconnu sur ce serveur → `'No giveaway with that number.'`) :

| Sous-commande | Options | Effet |
|---|---|---|
| `end` | `id` | pas `open` → `'This giveaway has already ended.'` ; `deferReply` ; `scheduler.cancel(taskId)` ; `endGiveaway` ; `'not-open'` → même message ; sinon `` `Giveaway #${id} ended.` `` |
| `reroll` | `id`, `winners?` (1–20, défaut 1) | pas `ended` → `'You can only reroll a giveaway that has ended.'` ; `deferReply` ; `pickWinners(validCandidates(…, exclude: winnerIds), winners)` ; `addWinners` ; message mis à jour (gagnants cumulés) ; annonce `rerollAnnouncement` (`{ users: nouveaux }`) ; réponse `'Rerolled.'` |
| `cancel` | `id` | `cancelGiveaway` null → `'This giveaway has already ended.'` ; `scheduler.cancel(taskId)` ; message mis à jour (`cancelled`, échec → `logger.warn`) ; réponse `` `Giveaway #${id} cancelled.` `` |

- Produces (`events.ts`) : `messageDelete` → `cancelByMessage` puis `scheduler.cancel(taskId)` ; `messageDeleteBulk` → idem pour chaque id ; `channelDelete` → `cancelByChannel` puis annule chaque tâche. Chaque gestionnaire : try / `logger.warn`.

**README** : section « Giveaways » (lancer, participer/se retirer, conditions, fin automatique même après un redémarrage, `end`/`reroll`/`list`/`cancel`, réservé aux modérateurs) ; « Limites connues » : un giveaway dure entre 1 minute et 60 jours ; les conditions (rôle, niveau) sont revérifiées au tirage ; si le bot est éteint à l'heure de fin, le tirage a lieu au redémarrage ; supprimer le message d'un giveaway l'annule.

- [ ] **Step 1:** Brancher `setup` (tâche `giveaway:end`), `events`, et les sous-commandes `end`, `reroll`, `cancel`.
- [ ] **Step 2:** Écrire `endGiveaway`, `validCandidates`, `events.ts`, README.
- [ ] **Step 3:** `npm test && npm run build && npm run lint` → vert, 0 avertissement.
- [ ] **Step 4: Commit** — `feat(giveaways): ending, reroll, cancel and README`
