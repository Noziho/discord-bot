# Niveaux et XP — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** XP à l'écrit et en vocal, niveaux, annonces, rôles de récompense, multiplicateurs, exclusions, `/rank` en image, `/top` paginé et `/xp` pour les admins — étape 6 de la §9 de la conception.

**Architecture:** Les calculs de niveau (`src/core/level-math.ts`) et l'accès aux données d'XP (`src/db/levels.ts`) sont hors du module, parce que les giveaways (étape 9) devront lire le niveau d'un membre sans importer le module `levels`. Le module `src/modules/levels` contient les règles pures (gain d'XP, exclusions, multiplicateur, rôles de récompense, gagnants en vocal), les événements (messages, minuterie vocale, nettoyage) et les commandes. La carte `/rank` est dessinée dans `src/core/canvas/`, avec les aides de dessin partagées avec la carte de bienvenue.

**Tech Stack:** Node ≥ 22, TypeScript strict ESM (imports relatifs en `.js`), discord.js 14.28, better-sqlite3 + drizzle (migration via `npm run db:generate`, jamais écrite à la main), @napi-rs/canvas, Vitest, Biome. Aucune nouvelle dépendance.

**Spec:** `docs/superpowers/specs/2026-12-10-bot-discord-design.md` (§7.0, §7.8)

## Global Constraints

- **Tout en anglais** : commandes, options, choix, réponses, annonces par défaut, texte de la carte, logs console, commentaires, tests. Seul le README est en français.
- Commandes : `setContexts(InteractionContextType.Guild)`, pas de `setDefaultMemberPermissions`. Accès via `COMMAND_ACCESS` : `levels` et `xp` → `{ level: 'admin', native: PermissionFlagsBits.ManageGuild }` ; `rank` et `top` → `{ level: 'everyone' }`.
- Réponses de configuration : éphémères ; erreurs attendues = `UserError`. `/rank` et `/top` sont publics.
- **Valeurs de la conception** : XP texte = entier aléatoire de 15 à 25 inclus, au plus une fois par **60 s** par membre et par serveur ; XP vocal = **10 par minute** ; XP pour passer du niveau n à n+1 = **5n² + 50n + 100** ; `/top` = **10 par page**.
- Le multiplicateur (0,1 à 5) s'applique au gain puis on arrondit à l'entier le plus proche. Un membre avec plusieurs rôles multiplicateurs prend **le plus grand**.
- Les bots, les webhooks, les messages système et les messages hors serveur ne gagnent jamais d'XP.
- Les annonces ne mentionnent **que** le membre concerné : `allowedMentions: { users: [memberId] }`.
- Rôles de récompense : refusés à la configuration selon `roleProblem` de `src/core/role-safety.ts` (au-dessus du bot, géré, `@everyone`, dangereux, au-dessus de l'appelant, permissions que l'appelant n'a pas — `callerPermissions`, sauf propriétaire / Administrateur) ; filtrés à chaque attribution par `assignableRoleIds`. Changements de rôles d'un membre en **un seul** `member.roles.set(...)`.
- Un événement (message, minuterie, suppression) ne lance jamais d'erreur : échec → `ctx.logger.warn`.
- Les modules n'importent que `src/core` et `src/db`.
- `npm ci` dépend de `.npmrc` (`ignore-scripts=true`) ; ne pas le retirer.

## Review Focus

1. **Bornes de la formule** : 0 XP → niveau 0 ; exactement 100 XP → niveau 1 ; 99 → niveau 0 avec 99/100 ; un gros total (10 millions) ne boucle pas indéfiniment. (Task 1.)
2. **XP retirée sous zéro ou au-delà d'un niveau** : `/xp remove` ne descend jamais sous 0 et retire les rôles de récompense au-dessus du nouveau niveau. (Task 1 `addXp` ; Task 3 `rewardRoleChanges` ; Task 6.)
3. **Vocal à deux dont un sourd, un bot ou le salon AFK** → personne ne gagne d'XP. (Task 3 `voiceEarners`.)
4. **Message dans un fil d'un salon exclu** → pas d'XP. (Task 3 `isExcluded`.)
5. **Plusieurs passages de niveau d'un coup** (`/xp give` énorme) → une seule annonce au niveau final, tous les rôles de récompense jusqu'à ce niveau. (Task 3, Task 5.)

---

## File Structure

```
src/core/level-math.ts             xpToNext, levelFromXp
src/db/schema.ts                   + levelMember, levelConfig, levelReward, levelMultiplier
drizzle/0005_*.sql                 migration générée
src/db/levels.ts                   XP des membres, rang, classement, config, récompenses, multiplicateurs
src/core/canvas/draw.ts            aides partagées (tryLoad, fitText, avatar rond) extraites de greeting-card
src/core/canvas/rank-card.ts       carte /rank
src/modules/levels/rules.ts        règles pures
src/modules/levels/level-up.ts     récompenses + annonce après un gain
src/modules/levels/events.ts       messageCreate, minuterie vocale, nettoyage
src/modules/levels/commands.ts     /levels, /xp
src/modules/levels/rank.ts         /rank, /top (+ boutons de page)
src/modules/levels/index.ts        levelsModule
src/core/permissions.ts            + levels, xp, rank, top
src/modules/index.ts               + levelsModule
README.md                          section niveaux
tests/core/level-math.test.ts, tests/db/levels.test.ts, tests/core/canvas/rank-card.test.ts
tests/modules/levels/rules.test.ts
tests/modules/index.test.ts        26 commandes slash
```

---

### Task 1: Calcul des niveaux et XP des membres

**Files:**
- Create: `src/core/level-math.ts`, `src/db/levels.ts` (partie membres)
- Modify: `src/db/schema.ts` (les **quatre** tables), `drizzle/` (généré)
- Test: `tests/core/level-math.test.ts`, `tests/db/levels.test.ts`

**Interfaces:**
- Produces (`level-math.ts`) :
  - `xpToNext(level: number): number` = `5 * level ** 2 + 50 * level + 100`.
  - `levelFromXp(totalXp: number): { level: number; xpIntoLevel: number; xpForNext: number }` — boucle sur `xpToNext` ; `totalXp` < 0 traité comme 0.
- Produces (`schema.ts`), toutes avec `guildId` text non nul :
  - `levelMember` (`level_member`) : `guildId`, `userId` text ; `xp` integer non nul défaut 0 ; clé primaire composée `(guildId, userId)` ; index `(guildId, xp)`.
  - `levelConfig` (`level_config`) : `guildId` PK ; `announceMode` text enum `['same','channel','off']` défaut `'same'` ; `announceChannelId`, `announceMessage` text nullables ; `rewardMode` text enum `['stack','replace']` défaut `'stack'` ; `excludedChannelIds`, `excludedRoleIds` text non nuls défaut `'[]'` ; `updatedAt` timestamp `$defaultFn`.
  - `levelReward` (`level_reward`) : `id` PK auto ; `guildId` ; `level` integer non nul ; `roleId` text non nul ; index unique `(guildId, roleId)`.
  - `levelMultiplier` (`level_multiplier`) : `id` PK auto ; `guildId` ; `roleId` text non nul ; `value` real non nul ; index unique `(guildId, roleId)`.
- Produces (`levels.ts`, partie membres) :
  - `getXp(db, guildId, userId): number` (0 si absent).
  - `addXp(db, guildId, userId, delta: number): { before: number; after: number }` — transaction ; `after = max(0, before + delta)` ; insère ou met à jour.
  - `addXpMany(db, guildId, gains: { userId: string; amount: number }[]): { userId: string; before: number; after: number }[]` — une seule transaction.
  - `setXp(db, guildId, userId, xp: number): void` ; `resetMember(db, guildId, userId): void` (supprime la ligne) ; `resetGuild(db, guildId): number` (nombre de lignes supprimées).
  - `rankOf(db, guildId, userId): number | null` — `null` si XP 0 ; sinon 1 + nombre de membres du serveur avec plus d'XP (ex æquo = même rang).
  - `topPage(db, guildId, page: number, pageSize = 10): { userId: string; xp: number }[]` (page commence à 0 ; tri XP décroissant puis `userId` croissant ; XP 0 exclus) ; `rankedCount(db, guildId): number`.

- [ ] **Step 1: Écrire les tests**

```ts
it('uses 5n² + 50n + 100', () => {
	expect(xpToNext(0)).toBe(100);
	expect(xpToNext(1)).toBe(155);
	expect(xpToNext(10)).toBe(1100);
});
it('computes levels at the boundaries', () => {
	expect(levelFromXp(0)).toEqual({ level: 0, xpIntoLevel: 0, xpForNext: 100 });
	expect(levelFromXp(99)).toEqual({ level: 0, xpIntoLevel: 99, xpForNext: 100 });
	expect(levelFromXp(100)).toEqual({ level: 1, xpIntoLevel: 0, xpForNext: 155 });
	expect(levelFromXp(255)).toEqual({ level: 2, xpIntoLevel: 0, xpForNext: 220 });
	expect(levelFromXp(-5).level).toBe(0);
	expect(levelFromXp(10_000_000).level).toBeGreaterThan(100);
});
```

`tests/db/levels.test.ts` (`createDb(':memory:')`) :
- `addXp` crée la ligne, cumule, ne descend jamais sous 0 (`addXp(db,'g','u',-50)` sur 20 → `{ before: 20, after: 0 }`) ;
- `addXpMany` renvoie avant / après pour chacun ;
- `rankOf` : 3 membres (300, 300, 100) → rangs 1, 1, 3 ; membre sans XP → `null` ; un autre serveur n'influe pas ;
- `topPage` : 12 membres → page 0 = 10 lignes triées, page 1 = 2 lignes ; `rankedCount` = 12 ;
- `resetMember`, `resetGuild` (ne touche pas un autre serveur).

- [ ] **Step 2:** `npx vitest run tests/core/level-math.test.ts tests/db/levels.test.ts` → FAIL.
- [ ] **Step 3:** Écrire `level-math.ts`, les quatre tables, `npm run db:generate`, la partie membres de `levels.ts`.
- [ ] **Step 4:** `npm test && npm run build && npm run lint` → vert, 0 avertissement.
- [ ] **Step 5: Commit** — `feat(levels): level math and member XP storage`

---

### Task 2: Configuration, récompenses, multiplicateurs

**Files:**
- Modify: `src/db/levels.ts`
- Test: `tests/db/levels.test.ts`

**Interfaces:**
- Produces :
  - `DEFAULT_LEVEL_MESSAGE = 'GG {user}, you reached level **{level}**!'`.
  - `type LevelConfig = { guildId; announceMode: 'same' | 'channel' | 'off'; announceChannelId: string | null; announceMessage: string; rewardMode: 'stack' | 'replace'; excludedChannelIds: string[]; excludedRoleIds: string[] }` (`announceMessage` résolu avec le défaut).
  - `getLevelConfig(db, guildId): LevelConfig` ; `updateLevelConfig(db, guildId, patch)` (champs de `LevelConfig` sauf listes et `guildId` ; `announceMessage: null` remet le défaut).
  - `addExclusion(db, guildId, kind: 'channel' | 'role', id): boolean` (false si déjà là) ; `removeExclusion(db, guildId, kind, id): boolean`. Limite **25** par type → `UserError('You can exclude at most 25 channels.')` / `'… 25 roles.'`.
  - `type LevelReward = { id; guildId; level; roleId }` ; `listRewards(db, guildId): LevelReward[]` (tri niveau puis id) ; `addReward(db, guildId, level, roleId): LevelReward` — rôle déjà récompense → `UserError('That role is already a reward.')` ; 25 max → `UserError('You can have at most 25 rewards.')` ; `removeReward(db, guildId, roleId): boolean`.
  - `listMultipliers(db, guildId): { roleId: string; value: number }[]` ; `setMultiplier(db, guildId, roleId, value)` (insère ou remplace ; 25 max → `UserError('You can have at most 25 multipliers.')`) ; `removeMultiplier(db, guildId, roleId): boolean`.
  - `forgetRole(db, guildId, roleId): void` (récompense, multiplicateur, exclusion) ; `forgetChannel(db, guildId, channelId): void` (exclusion, salon d'annonce remis à `null`).

- [ ] **Step 1: Écrire les tests** — défauts d'un serveur inconnu ; mise à jour et remise au défaut du message ; exclusions (doublon → false, limite, retrait) ; récompenses (doublon, limite, tri, retrait) ; multiplicateurs (remplacement de valeur, limite, retrait) ; `forgetRole` / `forgetChannel` n'affectent pas un autre serveur.
- [ ] **Step 2:** `npx vitest run tests/db/levels.test.ts` → FAIL.
- [ ] **Step 3:** Écrire la partie configuration de `levels.ts` (listes JSON lues comme `parseIds` de `src/db/greeting-config.ts`).
- [ ] **Step 4:** `npm test && npm run build && npm run lint` → vert.
- [ ] **Step 5: Commit** — `feat(levels): level config, rewards and multipliers storage`

---

### Task 3: Règles pures

**Files:**
- Create: `src/modules/levels/rules.ts`
- Test: `tests/modules/levels/rules.test.ts`

**Interfaces:**
- Consumes : `LevelConfig`, `LevelReward` (Task 2), `levelFromXp` (Task 1).
- Produces :
  - `messageXp(random: () => number, multiplier: number): number` — `base = 15 + Math.floor(random() * 11)` (15 à 25), résultat `Math.round(base * multiplier)`.
  - `VOICE_XP_PER_MINUTE = 10` ; `TEXT_COOLDOWN_MS = 60_000`.
  - `multiplierFor(memberRoleIds: ReadonlySet<string>, multipliers: { roleId: string; value: number }[]): number` — le plus grand des rôles du membre, sinon 1.
  - `isExcluded(cfg: Pick<LevelConfig,'excludedChannelIds'|'excludedRoleIds'>, channelIds: string[], memberRoleIds: ReadonlySet<string>): boolean` — `channelIds` = salon du message et, pour un fil, son salon parent (et sa catégorie si présente).
  - `type VoiceMember = { userId: string; bot: boolean; deaf: boolean }` ; `voiceEarners(members: VoiceMember[], isAfkChannel: boolean): string[]` — salon AFK → `[]` ; sinon les non-bots non sourds, **seulement s'ils sont au moins 2**, sinon `[]`.
  - `rewardRoleChanges(rewards: LevelReward[], level: number, mode: 'stack' | 'replace', memberRoleIds: ReadonlySet<string>): { add: string[]; remove: string[] }` :
    - `stack` : doit avoir toutes les récompenses de niveau ≤ `level`, aucune de niveau > `level` ;
    - `replace` : doit avoir seulement les récompenses du plus haut niveau atteint (≤ `level`) ; toutes les autres récompenses retirées ;
    - `add` / `remove` ne contiennent que de vrais changements.
  - `renderLevelMessage(template: string, userId: string, level: number): string` — remplace `{user}` (`<@id>`) et `{level}` en une passe ; coupe à 2000.
  - `leveledUp(before: number, after: number): number | null` — niveau final si `levelFromXp(after).level > levelFromXp(before).level`, sinon `null`.

- [ ] **Step 1: Écrire les tests**

```ts
it('gives 15 to 25 XP, scaled and rounded', () => {
	expect(messageXp(() => 0, 1)).toBe(15);
	expect(messageXp(() => 0.9999, 1)).toBe(25);
	expect(messageXp(() => 0, 1.5)).toBe(23); // 22.5 → 23
});
it('takes the highest multiplier', () => {
	expect(multiplierFor(new Set(['a', 'b']), [{ roleId: 'a', value: 1.5 }, { roleId: 'b', value: 2 }])).toBe(2);
	expect(multiplierFor(new Set(['x']), [{ roleId: 'a', value: 1.5 }])).toBe(1);
});
it('excludes threads of excluded channels', () => {
	const cfg = { excludedChannelIds: ['parent'], excludedRoleIds: [] };
	expect(isExcluded(cfg, ['thread', 'parent'], new Set())).toBe(true);
});
it('needs two listening humans outside AFK', () => {
	const u = (id: string, o: Partial<VoiceMember> = {}) => ({ userId: id, bot: false, deaf: false, ...o });
	expect(voiceEarners([u('a'), u('b')], false)).toEqual(['a', 'b']);
	expect(voiceEarners([u('a'), u('b', { deaf: true })], false)).toEqual([]);
	expect(voiceEarners([u('a'), u('bot', { bot: true })], false)).toEqual([]);
	expect(voiceEarners([u('a'), u('b')], true)).toEqual([]);
});
it('stacks or replaces rewards', () => {
	const r = (level: number, roleId: string) => ({ id: level, guildId: 'g', level, roleId });
	const rewards = [r(5, 'r5'), r(10, 'r10'), r(20, 'r20')];
	expect(rewardRoleChanges(rewards, 12, 'stack', new Set(['r20']))).toEqual({ add: ['r5', 'r10'], remove: ['r20'] });
	expect(rewardRoleChanges(rewards, 12, 'replace', new Set(['r5']))).toEqual({ add: ['r10'], remove: ['r5'] });
	expect(rewardRoleChanges(rewards, 3, 'replace', new Set())).toEqual({ add: [], remove: [] });
});
it('renders {user} and {level}', () => {
	expect(renderLevelMessage('GG {user} → {level} {x}', 'u', 7)).toBe('GG <@u> → 7 {x}');
});
it('detects multi-level jumps', () => {
	expect(leveledUp(0, 99)).toBeNull();
	expect(leveledUp(0, 1000)).toBe(levelFromXp(1000).level);
});
```

- [ ] **Step 2:** `npx vitest run tests/modules/levels/rules.test.ts` → FAIL.
- [ ] **Step 3:** Écrire `rules.ts`.
- [ ] **Step 4:** test → PASS ; `npm run lint` → 0.
- [ ] **Step 5: Commit** — `feat(levels): XP, reward and voice rules`

---

### Task 4: Carte `/rank`

**Files:**
- Create: `src/core/canvas/draw.ts`, `src/core/canvas/rank-card.ts`
- Modify: `src/core/canvas/greeting-card.ts` (utilise `draw.ts`, rendu inchangé)
- Test: `tests/core/canvas/rank-card.test.ts` (les tests de `greeting-card` doivent rester verts)

**Interfaces:**
- Produces (`draw.ts`) : `tryLoadImage(buffer: Buffer | null): Promise<Image | null>` ; `fitText(ctx, text, weight, maxSize, maxWidth, minSize = 32): string` ; `drawRoundAvatar(ctx, avatar: Image | null, cx, cy, radius, ringWidth): void` (anneau blanc, avatar ou disque gris `#80848E`) — déplacés de `greeting-card.ts`.
- Produces (`rank-card.ts`) :
  - `RANK_CARD_WIDTH = 934`, `RANK_CARD_HEIGHT = 282`.
  - `renderRankCard(o: { username: string; avatar: Buffer | null; level: number; rank: number | null; xpIntoLevel: number; xpForNext: number }): Promise<Buffer>` — fond `#2B2D31` ; avatar rond à gauche ; nom (réduit / coupé avec « … ») ; « Level N » ; « Rank #R » ou « Unranked » ; barre de progression arrondie (fond `#484B51`, remplissage `#5865F2`, largeur proportionnelle, bornée à 0–100 %) ; « X / Y XP » (nombres avec séparateur de milliers `en-US`).

- [ ] **Step 1: Écrire les tests** — PNG 934×282 sans avatar ; avatar illisible et nom de 200 caractères → toujours 934×282 ; `xpIntoLevel > xpForNext` et `xpForNext = 0` ne plantent pas.
- [ ] **Step 2:** `npx vitest run tests/core/canvas` → FAIL (rank-card manquant).
- [ ] **Step 3:** Extraire `draw.ts`, écrire `rank-card.ts`. Générer une carte dans le scratchpad et la regarder (contrôle visuel noté dans le rapport).
- [ ] **Step 4:** `npm test && npm run build && npm run lint` → vert.
- [ ] **Step 5: Commit** — `feat(core): rank card image`

---

### Task 5: Gain d'XP (messages, vocal) et passage de niveau

**Files:**
- Create: `src/modules/levels/level-up.ts`, `src/modules/levels/events.ts`, `src/modules/levels/index.ts`
- Modify: `src/modules/index.ts` (+ `levelsModule`)

**Interfaces:**
- Consumes : Tasks 1–3 ; `assignableRoleIds` (`src/core/role-safety.ts`) ; `createCooldown` (`src/core/cooldown.ts`).
- Produces :
  - `handleXpGain(ctx: BotContext, guild: Guild, member: GuildMember, before: number, after: number, source: { channelId: string | null }): Promise<void>` (`level-up.ts`) — si `leveledUp(before, after)` est `null` : rien. Sinon :
    1. rôles : `rewardRoleChanges(listRewards, niveau, rewardMode, rôles du membre)`, filtrés par `assignableRoleIds` (rôles vivants, position du bot) ; un seul `member.roles.set(...)` s'il y a un changement ;
    2. annonce : `off` → rien ; `channel` → `announceChannelId` ; `same` → `source.channelId` (le salon du message, ou le chat texte du salon vocal) ; salon introuvable, non textuel ou sans permission Voir + Envoyer → rien ; message `renderLevelMessage(announceMessage, id, niveau)`, `allowedMentions: { users: [id] }`.
    Chaque échec → `ctx.logger.warn`, l'autre partie continue.
  - `syncRewards(ctx, guild, member, xp: number): Promise<void>` (`level-up.ts`) — étape 1 seule, au niveau actuel (utilisé par `/xp`).
  - `levelsModule: Module` (`name: 'levels'`) ; la Task 6 y ajoute les commandes et composants.

**Événements** (`events.ts`) :
- `messageCreate` : ignore bots, webhooks, messages système, hors serveur ; `isExcluded` (salon, parent du fil, catégorie ; rôles du membre) ; `createCooldown(TEXT_COOLDOWN_MS).tryConsume(`${guildId}:${userId}`)` ; `addXp(messageXp(Math.random, multiplierFor(...)))` puis `handleXpGain` avec `channelId` du message.
- `clientReady` : démarre **une seule** minuterie (`setInterval(…, 60_000).unref()`, protégée contre un double démarrage). À chaque minute, pour chaque serveur, chaque salon vocal ou scène qui n'est pas exclu : `voiceEarners` (`deaf` = `selfDeaf || serverDeaf` ; `isAfkChannel` = `channel.id === guild.afkChannelId`) ; membres aux rôles exclus retirés ; gain `Math.round(VOICE_XP_PER_MINUTE * multiplicateur)` ; `addXpMany` (une transaction par serveur) ; `handleXpGain` pour chaque gagnant qui monte de niveau, avec `channelId` = le salon vocal. Un serveur en échec n'empêche pas les autres.
- `roleDelete` → `forgetRole` ; `channelDelete` → `forgetChannel`. L'XP d'un membre qui quitte le serveur est **gardée**.

- [ ] **Step 1:** Brancher `levelsModule` vide dans `src/modules/index.ts` ; `npm test` → vert (aucune commande ajoutée encore).
- [ ] **Step 2:** Écrire `level-up.ts`, `events.ts`, `index.ts`.
- [ ] **Step 3:** `npm test && npm run build && npm run lint` → vert, 0 avertissement.
- [ ] **Step 4: Commit** — `feat(levels): text and voice XP, rewards and announcements`

---

### Task 6: Commandes `/levels`, `/xp`, `/rank`, `/top`

**Files:**
- Create: `src/modules/levels/commands.ts`, `src/modules/levels/rank.ts`
- Modify: `src/modules/levels/index.ts`, `src/core/permissions.ts` (+ `levels`, `xp`, `rank`, `top`), `tests/modules/index.test.ts` (+ 4 noms, **26** commandes slash, valeurs d'accès), `README.md`

**`/levels`** (accès `levels`) :

| Sous-commande | Options | Effet |
|---|---|---|
| `reward add` | `level` (1–1000), `role` | contrôles de configuration de `roleProblem` (position et permissions de l'appelant ; bot avec « Gérer les rôles » sinon `'I need the Manage Roles permission.'`) puis `addReward` |
| `reward remove` | `role` | `removeReward` ; absent → `'That role is not a reward.'` |
| `reward mode` | `mode` (choix `stack` / `replace`) | `updateLevelConfig` |
| `exclude add` / `exclude remove` | `channel?`, `role?` | exactement un des deux, sinon `'Pick a channel or a role.'` ; doublon / absent → `'Already excluded.'` / `'That is not excluded.'` |
| `multiplier set` | `role`, `value` (nombre 0.1–5) | `setMultiplier` |
| `multiplier remove` | `role` | absent → `'That role has no multiplier.'` |
| `announce` | `mode` (choix `same` / `channel` / `off`), `channel?`, `message?` (1–500) | `channel` requis en mode `channel` (`'Pick the announcement channel.'`) et le bot doit pouvoir y écrire ; `message` remplace le gabarit (`{user}`, `{level}`) |
| `settings` | — | embed éphémère : mode d'annonce, salon, message, mode de récompense, récompenses (`Level N → @rôle`), multiplicateurs, exclusions |

**`/xp`** (accès `xp`) : `give member amount` et `remove member amount` (1–1 000 000) ; refuse les bots (`"Bots don't earn XP."`) ; `addXp` puis `syncRewards` au nouveau niveau (sans annonce) ; réponse `'**@member** now has X XP (level N).'`. `reset member?` : avec membre → `resetMember` + `syncRewards(…, 0)` ; sans membre → bouton de confirmation éphémère `xp:reset-all:<userId>` (« Reset everyone » rouge) ; seul l'auteur peut confirmer (sinon `'This button is not for you.'`) ; confirmation → `resetGuild`, réponse `'XP reset for N members.'` (les rôles de récompense déjà donnés ne sont pas retirés — écrit dans la réponse).

**`/rank member?`** (tout le monde, public) : refuse les bots ; `deferReply()` ; avatar via `fetchImage` (`src/core/canvas/fetch-image.ts`), `levelFromXp(getXp)`, `rankOf` ; `editReply({ files: [{ attachment, name: 'rank.png' }] })`.

**`/top page?`** (tout le monde, public, page à partir de 1) : aucun membre classé → `'No one has earned XP yet.'` ; page bornée à `[1, total]` ; embed `COLORS.info` titre `'Leaderboard'`, lignes `**${rang}.** <@id> — Level ${niveau} (${xp.toLocaleString('en-US')} XP)`, pied `Page p/total` ; boutons « Previous » / « Next » (`top:<userId>:<page>`, désactivés aux bouts). Clic d'une autre personne → éphémère `'Use /top to browse the leaderboard yourself.'` ; sinon `i.update(...)`.

**README** : section « Niveaux » (commandes, formule, vocal à deux minimum, AFK et sourds exclus) ; « Limites connues » : le délai de 60 s entre deux gains est remis à zéro au redémarrage ; `/xp reset` sans membre ne retire pas les rôles déjà donnés.

- [ ] **Step 1:** Mettre à jour `tests/modules/index.test.ts` (`levels`, `xp`, `rank`, `top`, `toHaveLength(26)`, valeurs de `COMMAND_ACCESS`).
- [ ] **Step 2:** `npx vitest run tests/modules/index.test.ts` → FAIL.
- [ ] **Step 3:** Écrire `commands.ts`, `rank.ts`, brancher commandes et composant `top` / `xp` dans `levelsModule`, accès, README.
- [ ] **Step 4:** `npm test && npm run build && npm run lint` → vert, 0 avertissement.
- [ ] **Step 5: Commit** — `feat(levels): /levels, /xp, /rank and /top`
