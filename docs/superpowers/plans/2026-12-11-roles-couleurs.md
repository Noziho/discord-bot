# Rôles : panneaux, réactions et couleurs — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Panneaux de rôles (boutons ou menu, modes normal / unique / ajout seul), rôles par réaction et rôles de couleur `/color` — étape 5 de la §9 de la conception.

**Architecture:** Un module `src/modules/roles` (commandes `/roles` et `/color`, gestionnaire de composants, événements de réactions et de nettoyage) avec ses tables. Ce qui décide (quels rôles ajouter / retirer, rôle gérable ou non, rendu du panneau, lecture d'un emoji) est en fonctions pures testées ; les handlers Discord restent fins. Trois aides déjà écrites dans des modules (lien de message, couleur hex, erreurs d'API, sûreté des rôles) passent dans `src/core` pour être partagées, puisqu'un module n'importe jamais un autre module.

**Tech Stack:** Node ≥ 22, TypeScript strict ESM (imports relatifs en `.js`), discord.js 14, better-sqlite3 + drizzle (migration via `npm run db:generate`, jamais écrite à la main), Vitest, Biome. Aucune nouvelle dépendance.

**Spec:** `docs/superpowers/specs/2026-12-10-bot-discord-design.md` (§7.0, §7.7)

## Global Constraints

- **Tout en anglais** : commandes, options, choix, réponses, textes des panneaux, logs console, commentaires, tests. Seul le README est en français.
- Commandes : `setContexts(InteractionContextType.Guild)`, pas de `setDefaultMemberPermissions`. Accès via `COMMAND_ACCESS` : `roles` → `{ level: 'admin', native: PermissionFlagsBits.ManageGuild }` ; `color` → `{ level: 'everyone' }` ; `'color palette'` → `{ level: 'admin', native: PermissionFlagsBits.ManageGuild }` (vérifié dans le code de la sous-commande avec `hasLevel`, comme `requireAccess` de `src/modules/embeds/index.ts`).
- Réponses : éphémères ; erreurs attendues = `UserError` ; les réponses qui citent des rôles n'en notifient aucun (`allowedMentions: { parse: [] }`).
- **Le bot ne gère jamais** un rôle `@everyone`, géré par une intégration, au-dessus ou égal à son rôle le plus haut, ou ayant une permission de `DANGEROUS_ROLE_PERMISSIONS` (Administrator, BanMembers, KickMembers, ManageGuild, ManageRoles, ManageChannels, ManageWebhooks, ModerateMembers, MentionEveryone). Vérifié à la configuration **et** à chaque clic / réaction (le rôle a pu changer depuis).
- À la configuration, la personne doit être au-dessus du rôle, sauf le propriétaire du serveur.
- Limites : 25 rôles par panneau, 20 rôles par réaction par message, 24 couleurs par palette (25 options de menu moins « No color »).
- Un événement (réaction, suppression) ne lance jamais d'erreur : échec → `ctx.logger.warn`, rien d'autre.
- Les bots sont ignorés par les rôles par réaction.
- Les modules n'importent que `src/core` et `src/db`.
- `npm ci` dépend de `.npmrc` (`ignore-scripts=true`) ; ne pas le retirer.

## Review Focus

1. **Rôle de panneau, de réaction ou de couleur devenu dangereux ou passé au-dessus du bot après la configuration** → le clic ou la réaction ne le donne pas ; aucun gain de permissions. (Task 1 `assignableRoleIds`, appliqué en Task 4 et 5.)
2. **Mode unique : passer de A à B** → A est retiré, B ajouté ; recliquer B le retire. (Task 3 `planPanelClick`.)
3. **Mode ajout seul : cliquer un rôle déjà possédé** → rien n'est retiré. (Task 3.)
4. **Message du panneau ou rôle supprimé** → les lignes en base disparaissent ; un vieux bouton répond « This option is no longer configured. ». (Task 2 `deleteByMessage` / `deleteByRole`.)
5. **Emoji invalide (texte simple, emoji d'un autre serveur)** → « Invalid emoji. » et rien n'est enregistré. (Task 3 `parseEmojiInput` ; annulation en Task 4.)

---

## File Structure

```
src/core/parse.ts                  parseColor, formatColor, parseMessageLink, checkLinkTarget (déplacés d'embeds)
src/core/api-errors.ts             apiCode, mapApiError (déplacés d'embeds)
src/core/role-safety.ts            DANGEROUS_ROLE_PERMISSIONS, assignableRoleIds (déplacés de welcome), roleProblem
src/modules/embeds/*, welcome/*    imports mis à jour
src/core/client.ts                 + Partials.Reaction
src/db/schema.ts                   + rolePanel, rolePanelEntry, reactionRole, colorRole
drizzle/0004_*.sql                 migration générée
src/modules/roles/store.ts         accès base
src/modules/roles/panel.ts         planPanelClick, describeChange, panelEmbed, panelComponents, parseEmojiInput, reactionKey
src/modules/roles/color.ts         planColorChange, colorMenu
src/modules/roles/commands.ts      /roles
src/modules/roles/color-command.ts /color
src/modules/roles/events.ts        réactions + nettoyage
src/modules/roles/index.ts         rolesModule (commandes, composants, événements)
src/core/permissions.ts            + roles, color, 'color palette'
src/modules/index.ts               + rolesModule
README.md                          section rôles + limites
tests/core/parse.test.ts, tests/core/role-safety.test.ts
tests/modules/roles/{store,panel,color}.test.ts
tests/modules/index.test.ts        22 commandes slash
```

---

### Task 1: Aides partagées dans `src/core`

Déplacement sans changement de comportement, plus `roleProblem` et `formatColor`.

**Files:**
- Create: `src/core/parse.ts`, `src/core/api-errors.ts`, `src/core/role-safety.ts`
- Modify: `src/modules/embeds/builder.ts`, `src/modules/embeds/index.ts`, `src/modules/welcome/greeting.ts`, `src/modules/welcome/commands.ts`, `src/modules/welcome/events.ts`
- Test: créer `tests/core/parse.test.ts`, `tests/core/role-safety.test.ts` ; retirer des tests d'embeds et de welcome les blocs déplacés (`parseColor`, `parseMessageLink`, `checkLinkTarget`, `assignableRoleIds`, `DANGEROUS_ROLE_PERMISSIONS`)

**Interfaces:**
- Produces (`parse.ts`) : `parseColor(input: string): number | null` ; `formatColor(n: number): string` (`0xff5733` → `'#FF5733'`, toujours 6 chiffres) ; `type MessageLink = { guildId; channelId; messageId }` ; `parseMessageLink(link: string): MessageLink | null` ; `checkLinkTarget(link: string, guildId: string): MessageLink` (lance `UserError('Invalid message link.')` / `UserError('That message is not in this server.')`).
- Produces (`api-errors.ts`) : `apiCode(err: unknown): number | string | undefined` ; `mapApiError(err: unknown): never` — mêmes correspondances et mêmes textes qu'aujourd'hui dans `embeds/index.ts`.
- Produces (`role-safety.ts`) :
  - `DANGEROUS_ROLE_PERMISSIONS` (liste inchangée) ;
  - `type RoleFacts = { id: string; position: number; managed: boolean; permissions: bigint }` ;
  - `assignableRoleIds(roleIds, roles: Map<string, Omit<RoleFacts,'id'>>, botTopPosition, guildId): string[]` (inchangée) ;
  - `roleProblem(role: RoleFacts, o: { guildId: string; botTopPosition: number; callerTopPosition: number | null }): string | null` — `null` = gérable ; `callerTopPosition: null` = propriétaire ou contrôle de clic (pas de comparaison avec l'appelant). Messages, dans cet ordre :
    1. `@everyone` ou `managed` → `"I can't manage this role."`
    2. `position >= botTopPosition` → `'This role is above my highest role.'`
    3. permission dangereuse → `"This role has dangerous permissions, so I won't manage it."`
    4. `position >= callerTopPosition` → `'This role is equal to or above your highest role.'`

- [ ] **Step 1: Écrire les tests**

`tests/core/parse.test.ts` reprend tels quels les tests déplacés de `parseColor`, `parseMessageLink`, `checkLinkTarget`, plus :

```ts
it('formats colors as #RRGGBB', () => {
	expect(formatColor(0xff5733)).toBe('#FF5733');
	expect(formatColor(0x0000ff)).toBe('#0000FF');
});
```

`tests/core/role-safety.test.ts` reprend les tests déplacés d'`assignableRoleIds` / `DANGEROUS_ROLE_PERMISSIONS`, plus :

```ts
const base = { id: 'r', position: 3, managed: false, permissions: 0n };
const o = { guildId: 'g', botTopPosition: 5, callerTopPosition: 4 };
it('accepts a plain role below bot and caller', () => {
	expect(roleProblem(base, o)).toBeNull();
});
it('rejects @everyone and managed roles', () => {
	expect(roleProblem({ ...base, id: 'g' }, o)).toBe("I can't manage this role.");
	expect(roleProblem({ ...base, managed: true }, o)).toBe("I can't manage this role.");
});
it('rejects roles at or above the bot', () => {
	expect(roleProblem({ ...base, position: 5 }, o)).toBe('This role is above my highest role.');
});
it('rejects dangerous roles', () => {
	expect(roleProblem({ ...base, permissions: PermissionFlagsBits.ManageRoles }, o)).toBe(
		"This role has dangerous permissions, so I won't manage it.",
	);
});
it('rejects roles at or above the caller unless the caller check is skipped', () => {
	expect(roleProblem({ ...base, position: 4 }, o)).toBe(
		'This role is equal to or above your highest role.',
	);
	expect(roleProblem({ ...base, position: 4 }, { ...o, callerTopPosition: null })).toBeNull();
});
```

- [ ] **Step 2:** `npx vitest run tests/core/parse.test.ts tests/core/role-safety.test.ts` → FAIL (modules introuvables).
- [ ] **Step 3:** Créer les trois fichiers en **déplaçant** le code existant (pas de copie : les modules `embeds` et `welcome` importent désormais depuis `src/core`), écrire `formatColor` et `roleProblem`. `handleAutorole` de welcome garde ses propres messages.
- [ ] **Step 4:** `npm test && npm run build && npm run lint` → tout vert, même nombre de tests qu'avant + les nouveaux.
- [ ] **Step 5: Commit** — `refactor(core): share link, color, API error and role safety helpers`

---

### Task 2: Tables et accès base

**Files:**
- Modify: `src/db/schema.ts`, `drizzle/` (généré par `npm run db:generate`)
- Create: `src/modules/roles/store.ts`
- Test: `tests/modules/roles/store.test.ts` (base `createDb(':memory:')`, comme `tests/db/greeting-config.test.ts`)

**Interfaces:**
- Produces (`schema.ts`), toutes avec `createdAt` timestamp `$defaultFn` :
  - `rolePanel` (`role_panel`) : `id` PK auto ; `guildId`, `channelId`, `messageId` (index unique), `title` text non nuls ; `type` text enum `['buttons','menu']` ; `mode` text enum `['normal','unique','add_only']`.
  - `rolePanelEntry` (`role_panel_entry`) : `id` PK auto ; `panelId` integer non nul ; `roleId` text non nul ; `emoji`, `label` text nullables ; index unique `(panelId, roleId)`.
  - `reactionRole` (`reaction_role`) : `id` PK auto ; `guildId`, `channelId`, `messageId`, `emojiKey`, `emoji`, `roleId` text non nuls ; index unique `(messageId, emojiKey)`.
  - `colorRole` (`color_role`) : `id` PK auto ; `guildId`, `name`, `roleId` text non nuls ; `color` integer non nul ; index `(guildId)`.
- Produces (`store.ts`) :
  - `type PanelType = 'buttons' | 'menu'` ; `type PanelMode = 'normal' | 'unique' | 'add_only'`.
  - `type RolePanel = { id; guildId; channelId; messageId; title; type: PanelType; mode: PanelMode }` ; `type PanelEntry = { id; panelId; roleId; emoji: string | null; label: string | null }` ; `type ReactionRole = { id; guildId; channelId; messageId; emojiKey; emoji; roleId }` ; `type ColorRole = { id; guildId; name; color: number; roleId }`.
  - `MAX_PANEL_ENTRIES = 25`, `MAX_REACTIONS_PER_MESSAGE = 20`, `MAX_PALETTE = 24`.
  - Panneaux : `createPanel(db, p: Omit<RolePanel,'id'>): RolePanel` ; `getPanel(db, id): RolePanel | null` ; `getPanelByMessage(db, messageId): RolePanel | null` ; `listEntries(db, panelId): PanelEntry[]` (ordre d'`id`) ; `getEntry(db, id): PanelEntry | null` ; `addEntry(db, e: Omit<PanelEntry,'id'>): PanelEntry` ; `removeEntry(db, panelId, roleId): boolean` ; `deleteEntry(db, id): void`.
  - Réactions : `addReactionRole(db, r: Omit<ReactionRole,'id'>): ReactionRole` ; `getReactionRole(db, messageId, emojiKey): ReactionRole | null` ; `removeReactionRole(db, messageId, emojiKey): ReactionRole | null`.
  - Couleurs : `assertCanAddColor(db, guildId, name): void` ; `addColor(db, c: Omit<ColorRole,'id'>): ColorRole` (appelle `assertCanAddColor`) ; `listColors(db, guildId): ColorRole[]` (ordre d'`id`) ; `getColor(db, id): ColorRole | null` ; `removeColorByName(db, guildId, name): ColorRole | null` ; `deleteColor(db, id): void`.
  - Nettoyage : `deleteByMessage(db, messageId): void` (panneau + ses entrées + rôles par réaction) ; `deleteByRole(db, guildId, roleId): void` (entrées de panneaux, rôles par réaction et couleurs de ce rôle).
  - Erreurs (`UserError`), contrôlées dans une transaction comme `addEmbedButton` :
    - 26ᵉ entrée → `'This panel already has 25 roles.'` ; rôle déjà présent → `'That role is already on this panel.'`
    - 21ᵉ réaction → `'This message already has 20 reaction roles.'` ; même emoji → `'That emoji is already used on this message.'`
    - 25ᵉ couleur → `'The palette is full (24 colors).'` ; nom déjà pris, **sans tenir compte de la casse** → `'A color with that name already exists.'`

- [ ] **Step 1: Écrire les tests** — un `it` par ligne d'erreur ci-dessus, plus :

```ts
it('removes everything tied to a deleted message', () => {
	const p = createPanel(db, { guildId: 'g', channelId: 'c', messageId: 'm', title: 'T', type: 'buttons', mode: 'normal' });
	const e = addEntry(db, { panelId: p.id, roleId: 'r1', emoji: null, label: null });
	addReactionRole(db, { guildId: 'g', channelId: 'c', messageId: 'm', emojiKey: '👍', emoji: '👍', roleId: 'r2' });
	deleteByMessage(db, 'm');
	expect(getPanelByMessage(db, 'm')).toBeNull();
	expect(getEntry(db, e.id)).toBeNull();
	expect(getReactionRole(db, 'm', '👍')).toBeNull();
});
it('removes everything tied to a deleted role', () => {
	// entrée, réaction et couleur sur 'r1' + une entrée sur 'r2'
	deleteByRole(db, 'g', 'r1');
	// seules les lignes de 'r1' ont disparu ; 'r2' reste
});
it('finds colors by name regardless of case', () => {
	addColor(db, { guildId: 'g', name: 'Red', color: 0xff0000, roleId: 'r' });
	expect(removeColorByName(db, 'g', 'red')?.roleId).toBe('r');
	expect(listColors(db, 'g')).toEqual([]);
});
```

- [ ] **Step 2:** `npx vitest run tests/modules/roles/store.test.ts` → FAIL.
- [ ] **Step 3:** Ajouter les tables à `schema.ts`, `npm run db:generate` (crée `drizzle/0004_*.sql`), écrire `store.ts`.
- [ ] **Step 4:** `npm test && npm run build && npm run lint` → vert.
- [ ] **Step 5: Commit** — `feat(roles): role panel, reaction role and color tables`

---

### Task 3: Logique des panneaux

**Files:**
- Create: `src/modules/roles/panel.ts`
- Test: `tests/modules/roles/panel.test.ts`

**Interfaces:**
- Consumes : `RolePanel`, `PanelEntry`, `PanelMode` (Task 2) ; `COLORS` (`src/core/embeds.ts`) ; `truncate` (`src/core/text.ts`).
- Produces :
  - `planPanelClick(mode: PanelMode, panelRoleIds: string[], memberRoleIds: ReadonlySet<string>, clicked: string[]): { add: string[]; remove: string[] }` — un menu se comporte comme un clic sur chaque option choisie :
    - `normal` : chaque rôle cliqué possédé est retiré, sinon ajouté ;
    - `unique` (un seul rôle cliqué) : possédé → retiré ; sinon ajouté et tous les autres rôles du panneau possédés sont retirés ;
    - `add_only` : ajoute les rôles cliqués non possédés, ne retire jamais.
  - `describeChange(add: string[], remove: string[]): string` — `'Added <@&a>, <@&b>.'`, `'Removed <@&c>.'`, les deux séparés par une espace si besoin, `'Nothing changed.'` si les deux sont vides.
  - `panelEmbed(panel: RolePanel, entries: PanelEntry[]): EmbedBuilder` — titre = `panel.title`, couleur `COLORS.info`, description = une ligne par entrée `` `${emoji} ` `` (si emoji) + `<@&roleId>` + `` ` — ${label}` `` (si libellé) ; sans entrée : `'No roles yet. Add one with /roles panel add.'`
  - `panelComponents(panel: RolePanel, entries: PanelEntry[], roleNames: Map<string, string>): ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[]` — `[]` sans entrée. Texte d'une entrée = `label ?? roleNames.get(roleId) ?? 'Role'`, coupé à 80.
    - `buttons` : rangées de 5 boutons `Secondary`, `customId` `roles:btn:${entry.id}`, emoji si présent.
    - `menu` : un seul menu `roles:menu:${panel.id}`, placeholder `'Choose your roles'`, `minValues` 1, `maxValues` = `1` en mode `unique`, sinon le nombre d'entrées ; option `value` = `String(entry.id)`.
  - `parseEmojiInput(input: string): { key: string; value: string } | null` — emoji personnalisé `<:name:id>` ou `<a:name:id>` → `{ key: id, value: input nettoyé }` ; sinon chaîne nettoyée de 1 à 64 caractères, sans espace, **pas uniquement en ASCII imprimable** → `{ key: chaîne, value: chaîne }` ; sinon `null`. Discord valide le reste (Task 4).
  - `reactionKey(emoji: { id: string | null; name: string | null }): string | null` = `id ?? name`.

- [ ] **Step 1: Écrire les tests**

```ts
const has = (...ids: string[]) => new Set(ids);
it('normal mode toggles each clicked role', () => {
	expect(planPanelClick('normal', ['a', 'b'], has('a'), ['a', 'b'])).toEqual({ add: ['b'], remove: ['a'] });
});
it('unique mode swaps roles', () => {
	expect(planPanelClick('unique', ['a', 'b', 'c'], has('a', 'x'), ['b'])).toEqual({ add: ['b'], remove: ['a'] });
	expect(planPanelClick('unique', ['a', 'b'], has('b'), ['b'])).toEqual({ add: [], remove: ['b'] });
});
it('add-only mode never removes', () => {
	expect(planPanelClick('add_only', ['a', 'b'], has('a'), ['a', 'b'])).toEqual({ add: ['b'], remove: [] });
	expect(planPanelClick('add_only', ['a'], has('a'), ['a'])).toEqual({ add: [], remove: [] });
});
it('describes changes', () => {
	expect(describeChange(['a'], ['b'])).toBe('Added <@&a>. Removed <@&b>.');
	expect(describeChange([], [])).toBe('Nothing changed.');
});
it('lays out up to 25 buttons in rows of 5', () => {
	// 12 entrées en mode buttons → 3 rangées (5, 5, 2) ; customId 'roles:btn:<id>'
});
it('builds a single-choice menu in unique mode', () => {
	// mode unique, 3 entrées → un menu 'roles:menu:<panelId>', maxValues 1
});
it('falls back to the role name, then "Role", for labels', () => {});
it('parses emojis', () => {
	expect(parseEmojiInput('<:pog:123456789012345678>')).toEqual({ key: '123456789012345678', value: '<:pog:123456789012345678>' });
	expect(parseEmojiInput(' 👍 ')).toEqual({ key: '👍', value: '👍' });
	expect(parseEmojiInput('abc')).toBeNull();
	expect(parseEmojiInput('')).toBeNull();
	expect(parseEmojiInput('👍 👍')).toBeNull();
});
it('keys reactions by id, then name', () => {
	expect(reactionKey({ id: '1', name: 'pog' })).toBe('1');
	expect(reactionKey({ id: null, name: '👍' })).toBe('👍');
});
```

- [ ] **Step 2:** `npx vitest run tests/modules/roles/panel.test.ts` → FAIL.
- [ ] **Step 3:** Écrire `panel.ts`.
- [ ] **Step 4:** `npx vitest run tests/modules/roles/panel.test.ts` → PASS ; `npm run lint` → 0.
- [ ] **Step 5: Commit** — `feat(roles): panel click rules and rendering`

---

### Task 4: `/roles`, clics et réactions

**Files:**
- Create: `src/modules/roles/commands.ts`, `src/modules/roles/events.ts`, `src/modules/roles/index.ts`
- Modify: `src/core/permissions.ts` (+ `roles`), `src/core/client.ts` (+ `Partials.Reaction`), `src/modules/index.ts` (+ `rolesModule`), `tests/modules/index.test.ts` (+ `'roles'`, 21 commandes slash)

**Interfaces:**
- Consumes : Task 1 (`checkLinkTarget`, `mapApiError`, `apiCode`, `roleProblem`, `assignableRoleIds`), Task 2 (store), Task 3 (panel).
- Produces : `rolesModule: Module` (`name: 'roles'`, commande `roles`, composant de préfixe `roles`, événements ci-dessous). La Task 5 y ajoute `/color`.

**Commande `/roles`** (accès `roles`) :

| Sous-commande | Options |
|---|---|
| `panel create` | `channel` (texte / annonces, requis), `type` (choix `buttons` / `menu`, requis), `mode` (choix `normal` / `unique` / `add-only` → valeur `add_only`, requis), `title` (≤ 256, défaut `'Choose your roles'`) |
| `panel add` | `message_link`, `role`, `emoji?`, `label?` (≤ 80) |
| `panel remove` | `message_link`, `role` |
| `reaction add` | `message_link`, `emoji`, `role` |
| `reaction remove` | `message_link`, `emoji` |

Règles :
- Contrôles communs aux ajouts : le bot a « Gérer les rôles » (sinon `'I need the Manage Roles permission.'`) ; `roleProblem` avec la position la plus haute de l'appelant (`null` s'il est propriétaire) ; la personne voit le salon du message (`"You can't access that channel."`).
- `panel create` : le bot a Voir / Envoyer / Intégrer des liens dans le salon ; envoie `panelEmbed` sans composants, puis `createPanel`.
- `panel add` / `panel remove` : message absent de `role_panel` → `'That message is not a role panel.'` Après changement en base, réédite le message (`panelEmbed` + `panelComponents`). Si l'édition échoue, l'ajout est annulé (`deleteEntry`) ; code `50035` → `'Invalid emoji.'`, sinon `mapApiError`. Emoji fourni mais `parseEmojiInput` → `null` : `'Invalid emoji.'` avant toute écriture.
- `reaction add` : n'importe quel message du serveur. Le bot a Voir / Lire l'historique / Ajouter des réactions. `addReactionRole` puis `message.react(value)` ; échec → `removeReactionRole` puis `10014` / `50035` → `'Invalid emoji.'`, sinon `mapApiError`.
- `reaction remove` : rien trouvé → `'No reaction role uses that emoji on this message.'` Retire aussi la réaction du bot (échec ignoré).

**Composants** (`roles:btn:<entryId>`, `roles:menu:<panelId>`) : entrée, panneau ou serveur introuvable → `'This option is no longer configured.'` Sinon `planPanelClick`, puis seuls les rôles qui passent `assignableRoleIds` (rôles vivants du serveur, position du bot) sont ajoutés / retirés ; s'il en manque, la réponse se termine par `' Some roles could not be changed.'` Échec `50013` → `"I don't have permission to manage these roles."` Réponse éphémère `describeChange`, `allowedMentions: { parse: [] }`.

**Événements** (`events.ts`) :
- `messageReactionAdd` / `messageReactionRemove` : ignore les bots et les messages hors serveur ; `getReactionRole(messageId, reactionKey(emoji))` ; donne / retire le rôle s'il passe `assignableRoleIds`, sinon rien ; échec → `logger.warn`.
- `messageDelete` → `deleteByMessage` ; `messageDeleteBulk` → `deleteByMessage` pour chaque message ; `roleDelete` → `deleteByRole`.

- [ ] **Step 1:** Mettre à jour `tests/modules/index.test.ts` (`'roles'`, `toHaveLength(21)`) ; ajouter dans `tests/core/permissions.test.ts` (ou le test d'index) une vérification que `COMMAND_ACCESS.roles` vaut `{ level: 'admin', native: PermissionFlagsBits.ManageGuild }`.
- [ ] **Step 2:** `npx vitest run tests/modules/index.test.ts` → FAIL.
- [ ] **Step 3:** Écrire les trois fichiers, brancher le module, ajouter `Partials.Reaction`.
- [ ] **Step 4:** `npm test && npm run build && npm run lint` → vert.
- [ ] **Step 5: Commit** — `feat(roles): /roles panels, reaction roles and cleanup`

---

### Task 5: `/color`

**Files:**
- Create: `src/modules/roles/color.ts`, `src/modules/roles/color-command.ts`
- Modify: `src/modules/roles/index.ts` (+ commande `color`, composant de préfixe `color`), `src/core/permissions.ts` (+ `color`, `'color palette'`), `tests/modules/index.test.ts` (+ `'color'`, 22 commandes slash), `README.md`
- Test: `tests/modules/roles/color.test.ts`

**Interfaces:**
- Consumes : Task 1 (`parseColor`, `formatColor`, `assignableRoleIds`, `hasLevel` existant), Task 2 (couleurs, `MAX_PALETTE`).
- Produces :
  - `planColorChange(paletteRoleIds: string[], memberRoleIds: ReadonlySet<string>, chosenRoleId: string | null): { add: string[]; remove: string[] }` — retire toutes les couleurs possédées sauf celle choisie ; ajoute la choisie si elle n'est pas possédée.
  - `colorMenu(colors: ColorRole[]): ActionRowBuilder<StringSelectMenuBuilder> | null` — `null` sans couleur ; sinon menu `color:pick`, placeholder `'Choose a color'`, une option par couleur (`label` = nom, `description` = `formatColor(color)`, `value` = `String(id)`), puis l'option `{ label: 'No color', value: 'none' }`.

**Commande `/color`** (accès `color` = tout le monde ; la commande ne peut pas être lancée seule car elle a des sous-commandes) :

| Sous-commande | Accès | Effet |
|---|---|---|
| `pick` | tous | Réponse éphémère avec `colorMenu` ; palette vide → `'No colors are available yet.'` |
| `palette add name hex` | `'color palette'` | `name` 1–32 caractères après nettoyage ; `parseColor` → `null` : `'Invalid color. Use a hex code like #FF5733.'` ; bot sans « Gérer les rôles » → `'I need the Manage Roles permission.'` ; `assertCanAddColor` **avant** de créer le rôle ; crée un rôle (nom, couleur, aucune permission, non mentionnable), le place juste sous le rôle le plus haut du bot (`guild.roles.setPosition(role, me.roles.highest.position - 1)`, échec → `logger.warn`, on continue) ; `addColor` ; si l'écriture échoue, supprime le rôle créé. |
| `palette remove name` | `'color palette'` | `removeColorByName` → introuvable : `'No color with that name.'` ; supprime le rôle Discord (déjà supprimé : ignoré). |

Sans accès palette → `"You don't have permission to use this command."`

**Composant `color:pick`** : `none` → retire toutes les couleurs. Sinon `getColor` ; couleur absente ou rôle disparu → `deleteColor` si besoin, `'This color is no longer available.'` Applique `planColorChange` filtré par `assignableRoleIds`. Répond avec `i.update({ content, components: [] })` : `'Your color is now **${name}**.'` ou `'Your color was removed.'`

**README** : ajouter les commandes `/roles` et `/color`, et dans « Limites connues » : le bot a besoin de « Gérer les rôles » et son rôle doit être au-dessus des rôles qu'il distribue ; un rôle de couleur ne s'affiche que s'il est le rôle coloré le plus haut du membre.

- [ ] **Step 1: Écrire les tests**

```ts
it('swaps colors', () => {
	expect(planColorChange(['red', 'blue'], new Set(['red', 'x']), 'blue')).toEqual({ add: ['blue'], remove: ['red'] });
});
it('removes every color for "none"', () => {
	expect(planColorChange(['red', 'blue'], new Set(['red', 'blue']), null)).toEqual({ add: [], remove: ['red', 'blue'] });
});
it('does nothing when the color is already worn', () => {
	expect(planColorChange(['red'], new Set(['red']), 'red')).toEqual({ add: [], remove: [] });
});
it('builds the color menu with a "No color" option', () => {
	// 2 couleurs → 3 options, la dernière value 'none', description '#FF0000'
	expect(colorMenu([])).toBeNull();
});
```

Et dans `tests/modules/index.test.ts` : `'color'` ajouté, `toHaveLength(22)`, `COMMAND_ACCESS['color palette']` vaut `{ level: 'admin', native: PermissionFlagsBits.ManageGuild }`.

- [ ] **Step 2:** `npx vitest run tests/modules/roles/color.test.ts tests/modules/index.test.ts` → FAIL.
- [ ] **Step 3:** Écrire `color.ts`, `color-command.ts`, brancher dans `rolesModule`, ajouter les entrées d'accès, mettre à jour le README.
- [ ] **Step 4:** `npm test && npm run build && npm run lint` → vert.
- [ ] **Step 5: Commit** — `feat(roles): /color palette and picker`
