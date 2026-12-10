# Utilitaires + Embeds — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ajouter les commandes utilitaires (`/user`, `/avatar`, `/server`, `/ping`, `/botinfo`) et le constructeur d'embeds avec boutons à réponse (`/embed create|edit|button add`) — étape 3 de la §9 de la conception.

**Architecture:** Deux nouveaux modules (`src/modules/utility`, `src/modules/embeds`) branchés sur le registre existant, comme `config`/`moderation`/`report`. La logique (mise en forme, validation des champs d'embed, analyse des liens de message, stockage des boutons) est en fonctions pures ou accès BDD testés ; les handlers Discord restent fins et sont vérifiés manuellement.

**Tech Stack:** Node ≥ 22, TypeScript strict ESM, discord.js 14, better-sqlite3 + drizzle (migration via `npm run db:generate`), Vitest, Biome.

**Spec:** `docs/superpowers/specs/2026-12-10-bot-discord-design.md` (§7.0, §7.4, §7.5)

## Global Constraints

- **Tout en anglais** : noms de commandes/options, réponses, embeds, formulaires, logs console, commentaires, noms de tests. Seul le README est en français.
- Commandes : `setContexts(InteractionContextType.Guild)`, **pas** de `setDefaultMemberPermissions` ; accès défini **uniquement** via `COMMAND_ACCESS` dans `src/core/permissions.ts` (`access: COMMAND_ACCESS.<name>`), appliqué par le registre.
- Accès : `user`, `avatar`, `server`, `ping`, `botinfo` → `{ level: 'everyone' }` ; `embed` → `{ level: 'admin', native: PermissionFlagsBits.ManageGuild }` (§7 : configuration d'un module = niveau admin ou « Gérer le serveur »).
- Réponses éphémères (`MessageFlags.Ephemeral`) sauf `/user`, `/avatar`, `/server`, `/ping`, `/botinfo` (publiques) ; erreurs attendues = `UserError` (message affiché tel quel).
- Limites Discord : titre ≤ 256, description ≤ 4096, pied de page ≤ 2048, valeur de champ ≤ 1024, libellé de bouton ≤ 80, contenu de message ≤ 2000, **5 boutons max par message** (§7.5), `customId` ≤ 100.
- Les modules n'importent que `src/core` et `src/db`, jamais un autre module.
- Toute nouvelle table porte `guild_id` ; migration générée par `npm run db:generate` et commitée dans `drizzle/`.
- Installation : `npm ci` fonctionne grâce à `.npmrc` (`ignore-scripts=true`) ; ne pas le retirer.

## Review Focus

1. **Lien de message invalide, d'un autre serveur, ou message non envoyé par le bot** → « Invalid message link. » / « That message is not in this server. » / « I can only edit messages I sent. », rien n'est modifié. (Task 2 `parseMessageLink` + Task 4.)
2. **Embed vide** (ni titre ni description) → « An embed needs a title or a description. » (Task 2 `buildCustomEmbed`.)
3. **Couleur ou URL d'image invalide** → « Invalid color (use a hex code like #5865F2). » / « The image must be an http(s) URL. » (Task 2.)
4. **Clic sur un bouton dont la configuration a disparu** (ligne BDD supprimée) → « This button is no longer configured. » en éphémère, pas d'erreur générique. (Task 3 `getEmbedButton` → null + Task 4.)
5. **Le bot ne peut pas écrire dans le salon cible** → « I can't send messages in that channel. » au lieu de « Something went wrong. » (Task 4.)

---

## File Structure

```
src/modules/utility/format.ts        userInfoEmbed, serverInfoEmbed, botInfoEmbed (pur)
src/modules/utility/index.ts         5 commandes, utilityModule
src/modules/embeds/builder.ts        parseColor, parseMessageLink, buildCustomEmbed (pur)
src/modules/embeds/buttons.ts        accès BDD aux boutons + buttonRow
src/modules/embeds/index.ts          /embed, modals, handler de boutons, embedsModule
src/db/schema.ts                     + table embedButton
drizzle/0001_*.sql                   migration générée
src/core/permissions.ts              + entrées COMMAND_ACCESS
src/modules/index.ts                 + utilityModule, embedsModule
tests/modules/utility/format.test.ts
tests/modules/embeds/builder.test.ts
tests/modules/embeds/buttons.test.ts
tests/modules/index.test.ts          liste de commandes mise à jour
```

---

### Task 1: Module utilitaires

**Files:**
- Create: `src/modules/utility/format.ts`, `src/modules/utility/index.ts`
- Modify: `src/core/permissions.ts` (COMMAND_ACCESS), `src/modules/index.ts`, `tests/modules/index.test.ts`
- Test: `tests/modules/utility/format.test.ts`

**Interfaces:**
- Consumes: `formatDuration` (`src/core/duration.ts`), `truncate` (`src/core/text.ts`), `COLORS` (`src/core/embeds.ts`), `COMMAND_ACCESS`, types `Module`/`SlashCommand`.
- Produces:
  - `userInfoEmbed(u: { id: string; tag: string; avatarUrl: string; createdAt: Date; bot: boolean }, m: { joinedAt: Date | null; nickname: string | null; roleIds: string[] } | null, now: Date): EmbedBuilder` — titre = tag ; champs « ID », « Account created » (`<t:unix:D>` + « (Xd ago) » via `formatDuration` arrondi à la plus grande unité), « Bot » (Yes/No) ; si `m` : « Joined server » (ou « Unknown » si null), « Nickname » (ou « None »), « Roles (N) » = mentions `<@&id>` jointes par un espace, tronquées à 1024, « None » si vide ; si `m` null : champ « Member » = « Not in this server ». Miniature = avatarUrl.
  - `serverInfoEmbed(g: { name: string; id: string; iconUrl: string | null; ownerId: string; createdAt: Date; memberCount: number; channelCount: number; roleCount: number; boostCount: number; boostTier: number }): EmbedBuilder` — champs « Owner » (`<@id>`), « Created » (`<t:unix:D>`), « Members », « Channels », « Roles », « Boosts » (« N (level T) »), « ID ».
  - `botInfoEmbed(b: { tag: string; guildCount: number; uptimeMs: number; memoryMb: number; nodeVersion: string; discordJsVersion: string }): EmbedBuilder` — champs « Servers », « Uptime » (`formatDuration` de `uptimeMs/1000` arrondi à la seconde inférieure), « Memory » (« N MB », `Math.floor`), « Node.js », « discord.js ».
  - `utilityModule: Module` avec 5 commandes (§7.0) : `/user member?`, `/avatar member?`, `/server`, `/ping`, `/botinfo`. `/avatar` : embed avec l'image de l'avatar (taille 1024, avatar de serveur s'il existe sinon global). `/ping` : répond « Pinging… » puis édite en « Pong! Latency: N ms · API: M ms » (N = horodatage de la réponse − `i.createdTimestamp`, M = `client.ws.ping`, « n/a » si < 0).
  - `COMMAND_ACCESS` : `user`, `avatar`, `server`, `ping`, `botinfo` → `{ level: 'everyone' }`.

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
const now = new Date('2026-12-10T00:00:00Z');
const u = { id: '1', tag: 'alice', avatarUrl: 'https://x/a.png', createdAt: new Date('2026-12-07T00:00:00Z'), bot: false };

it('userInfoEmbed for a member lists roles and join date', () => {
  const e = userInfoEmbed(u, { joinedAt: new Date('2026-12-08T00:00:00Z'), nickname: null, roleIds: ['r1', 'r2'] }, now).toJSON();
  const f = Object.fromEntries(e.fields!.map((x) => [x.name, x.value]));
  expect(e.title).toBe('alice');
  expect(f['Account created']).toContain('3d ago');
  expect(f['Roles (2)']).toBe('<@&r1> <@&r2>');
  expect(f.Nickname).toBe('None');
  expect(f.Bot).toBe('No');
});
it('userInfoEmbed for a non-member says so', () => {
  const f = userInfoEmbed(u, null, now).toJSON().fields!;
  expect(f.find((x) => x.name === 'Member')?.value).toBe('Not in this server');
});
it('userInfoEmbed keeps huge role lists within limits', () => {
  const roleIds = Array.from({ length: 300 }, (_, i) => `${100000000000000000 + i}`);
  const f = userInfoEmbed(u, { joinedAt: null, nickname: 'x', roleIds }, now).toJSON().fields!;
  for (const x of f) expect(x.value.length).toBeLessThanOrEqual(1024);
  expect(f.find((x) => x.name === 'Joined server')?.value).toBe('Unknown');
});
it('serverInfoEmbed shows boosts with level', () => {
  const f = serverInfoEmbed({ name: 'S', id: '9', iconUrl: null, ownerId: '2', createdAt: now, memberCount: 10, channelCount: 4, roleCount: 3, boostCount: 7, boostTier: 2 }).toJSON().fields!;
  expect(f.find((x) => x.name === 'Boosts')?.value).toBe('7 (level 2)');
  expect(f.find((x) => x.name === 'Owner')?.value).toBe('<@2>');
});
it('botInfoEmbed formats uptime and memory', () => {
  const f = botInfoEmbed({ tag: 'bot', guildCount: 3, uptimeMs: 90_061_500, memoryMb: 87.6, nodeVersion: 'v26.13.1', discordJsVersion: '14.28.1' }).toJSON().fields!;
  expect(f.find((x) => x.name === 'Uptime')?.value).toBe('1d 1h 1m 1s');
  expect(f.find((x) => x.name === 'Memory')?.value).toBe('87 MB');
});
```

- [ ] **Step 2: `npm test` → FAIL (module introuvable)**
- [ ] **Step 3: Implémenter `format.ts`**
- [ ] **Step 4: `npm test` → PASS**
- [ ] **Step 5: Implémenter `index.ts`, les entrées `COMMAND_ACCESS`, enregistrer `utilityModule` ; mettre à jour `tests/modules/index.test.ts` (ajouter les 5 noms ; 16 commandes slash)**
- [ ] **Step 6: `npm test`, `npm run build`, `npm run lint` → tout vert, sans avertissement**
- [ ] **Step 7: Vérification manuelle (nécessite un token, sinon noter NON vérifié)** : les 5 commandes sur le serveur de test, `/user` sur un utilisateur qui n'est pas membre.
- [ ] **Step 8: Commit** `feat(utility): user, avatar, server, ping, botinfo`

---

### Task 2: Construction et validation des embeds

**Files:**
- Create: `src/modules/embeds/builder.ts`
- Test: `tests/modules/embeds/builder.test.ts`

**Interfaces:**
- Produces:
  - `parseColor(input: string): number | null` — accepte `#RRGGBB` ou `RRGGBB` (casse libre, espaces ignorés) ; sinon `null`.
  - `parseMessageLink(link: string): { guildId: string; channelId: string; messageId: string } | null` — accepte `https://discord.com/channels/G/C/M`, ainsi que `ptb.`, `canary.` et `discordapp.com` ; IDs = 17 à 20 chiffres ; sinon `null`.
  - `type EmbedFields = { title?: string; description?: string; color?: string; image?: string; footer?: string }` (chaînes brutes du formulaire ; vides = absentes après `trim`).
  - `buildCustomEmbed(f: EmbedFields): { ok: true; embed: EmbedBuilder } | { ok: false; error: string }` — erreurs exactes : `'An embed needs a title or a description.'`, `'Invalid color (use a hex code like #5865F2).'`, `'The image must be an http(s) URL.'`. Couleur absente → `COLORS.info`. Titre tronqué à 256, description à 4096, pied de page à 2048.
  - `embedToFields(e: { title?: string | null; description?: string | null; color?: number | null; image?: { url: string } | null; footer?: { text: string } | null }): EmbedFields` — pour préremplir le formulaire d'édition ; couleur rendue `#RRGGBB` en majuscules.

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
expect(parseColor('#5865F2')).toBe(0x5865f2);
expect(parseColor(' 5865f2 ')).toBe(0x5865f2);
for (const bad of ['', '#12345', 'blue', '#GGGGGG', '#1234567']) expect(parseColor(bad)).toBeNull();

expect(parseMessageLink('https://discord.com/channels/111111111111111111/222222222222222222/333333333333333333'))
  .toEqual({ guildId: '111111111111111111', channelId: '222222222222222222', messageId: '333333333333333333' });
expect(parseMessageLink('https://canary.discord.com/channels/111111111111111111/222222222222222222/333333333333333333')).not.toBeNull();
expect(parseMessageLink('https://discordapp.com/channels/111111111111111111/222222222222222222/333333333333333333')).not.toBeNull();
for (const bad of ['', 'hello', 'https://example.com/channels/1/2/3', 'https://discord.com/channels/@me/222222222222222222/333333333333333333'])
  expect(parseMessageLink(bad)).toBeNull();

expect(buildCustomEmbed({ title: '  ', description: '' })).toEqual({ ok: false, error: 'An embed needs a title or a description.' });
expect(buildCustomEmbed({ title: 'Hi', color: 'red' })).toEqual({ ok: false, error: 'Invalid color (use a hex code like #5865F2).' });
expect(buildCustomEmbed({ title: 'Hi', image: 'ftp://x/y.png' })).toEqual({ ok: false, error: 'The image must be an http(s) URL.' });
const ok = buildCustomEmbed({ title: 'T'.repeat(300), description: 'Body', color: '#57F287', image: 'https://x/y.png', footer: 'F' });
expect(ok.ok).toBe(true);
if (ok.ok) {
  const j = ok.embed.toJSON();
  expect(j.title).toHaveLength(256);
  expect(j.color).toBe(0x57f287);
  expect(j.image?.url).toBe('https://x/y.png');
  expect(j.footer?.text).toBe('F');
}
const def = buildCustomEmbed({ description: 'x' });
if (def.ok) expect(def.embed.toJSON().color).toBe(COLORS.info);

expect(embedToFields({ title: 'T', description: null, color: 0x57f287, image: { url: 'https://x/y.png' }, footer: null }))
  .toEqual({ title: 'T', description: '', color: '#57F287', image: 'https://x/y.png', footer: '' });
```

- [ ] **Step 2: `npm test` → FAIL**
- [ ] **Step 3: Implémenter `builder.ts`**
- [ ] **Step 4: `npm test` → PASS ; build et lint verts**
- [ ] **Step 5: Commit** `feat(embeds): embed validation and message links`

---

### Task 3: Stockage des boutons

**Files:**
- Modify: `src/db/schema.ts` (+ table), `drizzle/` (migration générée)
- Create: `src/modules/embeds/buttons.ts`
- Test: `tests/modules/embeds/buttons.test.ts`

**Interfaces:**
- Produces (`schema.ts`) : `embedButton` — `id` integer PK auto, `guildId` text, `channelId` text, `messageId` text, `label` text, `response` text, `createdAt` timestamp. Index `(messageId)`.
- Produces (`buttons.ts`) :
  - `MAX_BUTTONS_PER_MESSAGE = 5`
  - `type EmbedButton = { id: number; guildId: string; channelId: string; messageId: string; label: string; response: string }`
  - `addEmbedButton(db: Db, b: Omit<EmbedButton, 'id'>): EmbedButton` — lance `UserError('This message already has 5 buttons.')` si le message en a déjà 5 (vérifié dans la même transaction).
  - `listEmbedButtons(db: Db, messageId: string): EmbedButton[]` — ordre d'ajout (`id` croissant).
  - `getEmbedButton(db: Db, id: number): EmbedButton | null`
  - `buttonRow(buttons: EmbedButton[]): ActionRowBuilder<ButtonBuilder> | null` — `null` si liste vide ; boutons style `Secondary`, `customId` = `embed:btn:<id>`, libellé tronqué à 80.

- [ ] **Step 1: Ajouter la table, lancer `npm run db:generate`** → `drizzle/0001_*.sql` créé.
- [ ] **Step 2: Écrire les tests qui échouent** (`createDb(':memory:')` neuve par test)

```ts
const base = { guildId: 'g', channelId: 'c', messageId: 'm', label: 'Rules', response: 'Be nice' };
it('adds buttons in order and lists them per message', () => {
  const a = addEmbedButton(db, base);
  const b = addEmbedButton(db, { ...base, label: 'FAQ' });
  addEmbedButton(db, { ...base, messageId: 'other' });
  expect(listEmbedButtons(db, 'm').map((x) => x.id)).toEqual([a.id, b.id]);
});
it('refuses a sixth button on the same message', () => {
  for (let i = 0; i < 5; i++) addEmbedButton(db, base);
  expect(() => addEmbedButton(db, base)).toThrow('This message already has 5 buttons.');
});
it('getEmbedButton returns null for an unknown id', () => {
  expect(getEmbedButton(db, 999)).toBeNull();
});
it('buttonRow builds custom ids and truncates labels', () => {
  const b = addEmbedButton(db, { ...base, label: 'L'.repeat(120) });
  const row = buttonRow([b])!.toJSON();
  const btn = row.components[0] as { custom_id: string; label: string };
  expect(btn.custom_id).toBe(`embed:btn:${b.id}`);
  expect(btn.label).toHaveLength(80);
  expect(buttonRow([])).toBeNull();
});
```

- [ ] **Step 3: `npm test` → FAIL**
- [ ] **Step 4: Implémenter `buttons.ts`**
- [ ] **Step 5: `npm test` → PASS ; build et lint verts**
- [ ] **Step 6: Commit** `feat(embeds): button storage`

---

### Task 4: Commande `/embed` et réponses des boutons

**Files:**
- Create: `src/modules/embeds/index.ts`
- Modify: `src/core/permissions.ts` (COMMAND_ACCESS.embed), `src/modules/index.ts`, `tests/modules/index.test.ts`

**Interfaces:**
- Consumes: `parseMessageLink`, `buildCustomEmbed`, `embedToFields`, `EmbedFields` (Task 2) ; `addEmbedButton`, `listEmbedButtons`, `getEmbedButton`, `buttonRow`, `MAX_BUTTONS_PER_MESSAGE` (Task 3) ; `UserError`, `successEmbed`, `COMMAND_ACCESS`.
- Produces: `embedsModule: Module` avec la commande `embed` et un `ComponentHandler` de préfixe `embed`.
  - `/embed create channel:` (salon texte ou annonces) → formulaire `customId` `embed:create:<channelId>`, 5 champs `title` (court, ≤ 256), `description` (paragraphe, ≤ 4000), `color` (court, ≤ 7, « Hex color, e.g. #5865F2 »), `image` (court, ≤ 500), `footer` (court, ≤ 2048), tous facultatifs. À la soumission : `buildCustomEmbed` (erreur → `UserError`) ; envoi dans le salon ; réponse « Embed posted in <#id>. »
  - `/embed edit message_link:` → `parseMessageLink` (`null` → « Invalid message link. ») ; `guildId` ≠ serveur → « That message is not in this server. » ; message introuvable → « Message not found. » ; auteur ≠ bot → « I can only edit messages I sent. » ; puis formulaire `embed:edit:<channelId>:<messageId>` prérempli via `embedToFields` du premier embed. À la soumission : édite **uniquement** les embeds (les boutons restent) ; réponse « Embed updated. »
  - `/embed button add message_link: label:(≤ 80) response:(≤ 2000)` → mêmes vérifications de lien que `edit` ; `addEmbedButton` ; puis édite les `components` du message avec `buttonRow(listEmbedButtons(...))` ; réponse « Button added (N/5). »
  - Clic sur `embed:btn:<id>` : `getEmbedButton` ; `null` → « This button is no longer configured. » ; sinon réponse éphémère avec `response` (texte brut, pas d'embed). Ouvert à tous (les composants ne passent pas par `COMMAND_ACCESS`).
  - Avant tout envoi/édition, si le bot n'a pas `ViewChannel` + `SendMessages` (+ `EmbedLinks`) dans le salon (`channel.permissionsFor(guild.members.me)`) → « I can't send messages in that channel. »
  - `COMMAND_ACCESS.embed = { level: 'admin', native: PermissionFlagsBits.ManageGuild }`.

- [ ] **Step 1: Mettre à jour `tests/modules/index.test.ts`** (ajouter `embed` ; 17 commandes slash) → `npm test` FAIL
- [ ] **Step 2: Implémenter `index.ts`, l'entrée `COMMAND_ACCESS`, enregistrer `embedsModule`**
- [ ] **Step 3: `npm test`, `npm run build`, `npm run lint` → tout vert, sans avertissement**
- [ ] **Step 4: Vérification manuelle (token requis, sinon NON vérifié)** : créer un embed, l'éditer (les boutons restent), ajouter 5 boutons puis un 6e (refusé), cliquer un bouton, lien d'un autre serveur, message d'un autre utilisateur, salon où le bot ne peut pas écrire.
- [ ] **Step 5: Commit** `feat(embeds): /embed create, edit and response buttons`

---

## Après ce plan

Une branche `feat/utilitaires-embeds` fusionnée dans `main` après relecture finale ; prochaine étape §9 : bienvenue / départ / boosts.
