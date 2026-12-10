# Bienvenue / départ / boosts — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Messages de bienvenue et de départ (texte à variables + image générée), rôles automatiques, MP de bienvenue et remerciement des boosts — étape 4 de la §9 de la conception.

**Architecture:** Un module `src/modules/welcome` (commandes `/welcome`, `/goodbye`, `/boost` + événements membres) et une table de configuration par serveur. La génération d'image vit dans `src/core/canvas/` (réutilisée plus tard par `/rank` et les stats). Tout ce qui décide (gabarit, contenu du message, rôles attribuables, image) est en fonctions pures testées ; les handlers Discord restent fins.

**Tech Stack:** Node ≥ 22, TypeScript strict ESM, discord.js 14, better-sqlite3 + drizzle (migration via `npm run db:generate`), **@napi-rs/canvas** (nouvelle dépendance, binaires précompilés, compatible `ignore-scripts`), Vitest, Biome.

**Spec:** `docs/superpowers/specs/2026-12-10-bot-discord-design.md` (§7.0, §7.6)

## Global Constraints

- **Tout en anglais** : commandes, options, réponses, messages par défaut, texte des images, logs console, commentaires, tests. Seul le README est en français.
- Commandes : `setContexts(InteractionContextType.Guild)`, pas de `setDefaultMemberPermissions` ; accès **uniquement** via `COMMAND_ACCESS` : `welcome`, `goodbye`, `boost` → `{ level: 'admin', native: PermissionFlagsBits.ManageGuild }`.
- Réponses des commandes de configuration : éphémères ; erreurs attendues = `UserError`.
- Variables de gabarit : `{user}` (mention), `{username}` (nom d'utilisateur), `{server}` (nom du serveur), `{count}` (nombre de membres). Gabarit ≤ 1500 caractères ; message final tronqué à 2000.
- Les messages envoyés par ce module ne mentionnent **que** le membre concerné : `allowedMentions: { users: [memberId] }` (jamais `@everyone`, `@here` ni rôles, même si le gabarit les contient).
- Un événement membre ne lance jamais d'erreur : salon supprimé, permission manquante, MP fermés → `logger.warn` (ou rien pour les MP), le reste continue.
- Les bots qui rejoignent ou quittent sont ignorés (ni message, ni MP, ni rôle).
- Les modules n'importent que `src/core` et `src/db`.
- `npm ci` dépend de `.npmrc` (`ignore-scripts=true`) ; ne pas le retirer.

## Review Focus

1. **Gabarit contenant `@everyone`, `<@&role>` ou un pseudo piégé** → aucune mention de masse : seule la personne concernée est notifiée. (Task 3 `buildGreeting`.)
2. **Fond d'image cassé, lent, trop gros ou pas une image** → l'image est générée avec la couleur par défaut et le message part quand même. (Task 2 `fetchImage` + `renderGreetingCard`.)
3. **Membre en attente de validation des règles (`pending`)** → les rôles automatiques sont donnés quand il valide, pas avant. (Task 3 `autoroleTiming`.)
4. **Rôle automatique supprimé, géré par une intégration ou au-dessus du rôle du bot** → ignoré, les autres sont donnés. (Task 3 `assignableRoleIds` ; refusé dès l'ajout en Task 4.)
5. **Nom d'utilisateur très long** → le texte de l'image est réduit puis coupé avec « … », jamais hors de l'image. (Task 2.)

---

## File Structure

```
package.json / package-lock.json        + @napi-rs/canvas
src/db/schema.ts                        + table greetingConfig
drizzle/0003_*.sql                      migration générée
src/db/greeting-config.ts               lecture / mise à jour / autoroles
src/core/canvas/fetch-image.ts          téléchargement borné + cache
src/core/canvas/greeting-card.ts        image de bienvenue / départ
src/modules/welcome/template.ts         renderTemplate
src/modules/welcome/greeting.ts         buildGreeting, assignableRoleIds, autoroleTiming, isNewBoost
src/modules/welcome/index.ts            commandes + événements, welcomeModule
src/core/permissions.ts                 + entrées COMMAND_ACCESS
src/modules/index.ts                    + welcomeModule
tests/db/greeting-config.test.ts
tests/core/canvas/fetch-image.test.ts
tests/core/canvas/greeting-card.test.ts
tests/modules/welcome/template.test.ts
tests/modules/welcome/greeting.test.ts
tests/modules/index.test.ts             liste de commandes mise à jour
```

---

### Task 1: Configuration par serveur

**Files:**
- Modify: `src/db/schema.ts`, `drizzle/` (migration générée)
- Create: `src/db/greeting-config.ts`
- Test: `tests/db/greeting-config.test.ts`

**Interfaces:**
- Produces (`schema.ts`) : `greetingConfig` (`greeting_config`) — `guildId` text PK ; `welcomeChannelId`, `welcomeMessage`, `welcomeBackground`, `welcomeDm`, `goodbyeChannelId`, `goodbyeMessage`, `goodbyeBackground`, `boostChannelId`, `boostMessage` : text nullable ; `welcomeImage`, `goodbyeImage` : boolean non nul, défaut `true` ; `autoroleIds` : text non nul, défaut `'[]'` ; `updatedAt` timestamp `$defaultFn`.
- Produces (`greeting-config.ts`) :
  - `type GreetingConfig` = mêmes champs, `autoroleIds: string[]`, messages **résolus** (jamais null) via les défauts ci-dessous.
  - `DEFAULT_MESSAGES = { welcome: 'Welcome {user} to **{server}**!', goodbye: '**{username}** has left {server}.', boost: 'Thank you {user} for boosting **{server}**!' }`
  - `getGreetingConfig(db: Db, guildId: string): GreetingConfig` — valeurs par défaut si aucune ligne.
  - `updateGreetingConfig(db: Db, guildId: string, patch: Partial<Omit<GreetingConfig, 'guildId' | 'autoroleIds'>>): void` — upsert ; un message mis à `null` revient au défaut.
  - `MAX_AUTOROLES = 10` ; `addAutorole(db, guildId, roleId): void` (sans doublon ; `UserError('You can have at most 10 auto roles.')` au-delà) ; `removeAutorole(db, guildId, roleId): boolean` (false si absent).

- [ ] **Step 1: Ajouter la table, `npm run db:generate`** → `drizzle/0003_*.sql`
- [ ] **Step 2: Tests qui échouent** (`createDb(':memory:')` neuve par test) :

```ts
it('returns defaults for an unknown server', () => {
  const c = getGreetingConfig(db, 'g');
  expect(c.welcomeChannelId).toBeNull();
  expect(c.welcomeMessage).toBe('Welcome {user} to **{server}**!');
  expect(c.welcomeImage).toBe(true);
  expect(c.autoroleIds).toEqual([]);
});
it('updates fields and resets a message to default with null', () => {
  updateGreetingConfig(db, 'g', { welcomeChannelId: 'c1', welcomeMessage: 'Hi {user}' });
  expect(getGreetingConfig(db, 'g').welcomeMessage).toBe('Hi {user}');
  updateGreetingConfig(db, 'g', { welcomeMessage: null });
  expect(getGreetingConfig(db, 'g').welcomeMessage).toBe('Welcome {user} to **{server}**!');
  expect(getGreetingConfig(db, 'g').welcomeChannelId).toBe('c1');
});
it('manages auto roles without duplicates and caps them at 10', () => {
  addAutorole(db, 'g', 'r1'); addAutorole(db, 'g', 'r1');
  expect(getGreetingConfig(db, 'g').autoroleIds).toEqual(['r1']);
  for (let i = 2; i <= 10; i++) addAutorole(db, 'g', `r${i}`);
  expect(() => addAutorole(db, 'g', 'r11')).toThrow('You can have at most 10 auto roles.');
  expect(removeAutorole(db, 'g', 'r1')).toBe(true);
  expect(removeAutorole(db, 'g', 'r1')).toBe(false);
});
it('isolates servers', () => { /* updates on 'a' do not change 'b' */ });
```

- [ ] **Step 3: `npm test` → FAIL** · **Step 4: implémenter** · **Step 5: `npm test`, build, lint → vert**
- [ ] **Step 6: Commit** `feat(welcome): greeting configuration storage`

---

### Task 2: Génération d'image

**Files:**
- Modify: `package.json`, `package-lock.json` (`npm install @napi-rs/canvas`)
- Create: `src/core/canvas/fetch-image.ts`, `src/core/canvas/greeting-card.ts`
- Test: `tests/core/canvas/fetch-image.test.ts`, `tests/core/canvas/greeting-card.test.ts`

**Interfaces:**
- Produces (`fetch-image.ts`) :
  - `fetchImage(url: string, opts?: { timeoutMs?: number; maxBytes?: number; fetchFn?: typeof fetch }): Promise<Buffer | null>` — défauts `timeoutMs = 5000`, `maxBytes = 8 * 1024 * 1024` ; `null` si : protocole autre que http(s), statut non 2xx, `content-type` ne commençant pas par `image/`, taille annoncée ou réelle > `maxBytes` (lecture en flux, arrêt dès le dépassement), délai dépassé, erreur réseau. Ne lance jamais.
  - Cache mémoire des **fonds** seulement : `fetchBackground(url: string): Promise<Buffer | null>` = `fetchImage` mis en cache 10 min, 20 entrées max (les plus anciennes évincées) ; les échecs sont mis en cache 1 min.
- Produces (`greeting-card.ts`) :
  - `CARD_WIDTH = 1024`, `CARD_HEIGHT = 450`, `DEFAULT_CARD_COLOR = '#2B2D31'`
  - `renderGreetingCard(o: { title: string; subtitle: string; avatar: Buffer | null; background: Buffer | null }): Promise<Buffer>` — PNG. Fond : image recadrée pour couvrir (cover) assombrie (voile noir 40 %), sinon `DEFAULT_CARD_COLOR` ; avatar rond de 220 px centré en haut avec contour blanc 6 px (cercle gris si `avatar` null ou illisible) ; `title` en blanc gras 56 px max, `subtitle` en gris clair 34 px ; police `sans-serif` ; tout texte qui dépasse 900 px est réduit jusqu'à 32 px puis coupé avec `…`. Une image (fond ou avatar) illisible est ignorée, jamais d'erreur.

- [ ] **Step 1: Tests qui échouent**

```ts
// fetch-image: fake fetchFn returning Response objects
it('returns the bytes of an image response', async () => {
  const f = async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } });
  expect(await fetchImage('https://x/a.png', { fetchFn: f as typeof fetch })).toEqual(Buffer.from([1, 2, 3]));
});
it('rejects non-images, errors, big bodies and bad protocols', async () => {
  const html = async () => new Response('x', { headers: { 'content-type': 'text/html' } });
  const notFound = async () => new Response('x', { status: 404, headers: { 'content-type': 'image/png' } });
  const big = async () => new Response(new Uint8Array(20), { headers: { 'content-type': 'image/png' } });
  const boom = async () => { throw new Error('net'); };
  expect(await fetchImage('https://x', { fetchFn: html as typeof fetch })).toBeNull();
  expect(await fetchImage('https://x', { fetchFn: notFound as typeof fetch })).toBeNull();
  expect(await fetchImage('https://x', { fetchFn: big as typeof fetch, maxBytes: 10 })).toBeNull();
  expect(await fetchImage('https://x', { fetchFn: boom as typeof fetch })).toBeNull();
  expect(await fetchImage('file:///etc/passwd')).toBeNull();
});
it('gives up after the timeout', async () => {
  const slow = (_: unknown, init?: RequestInit) => new Promise<Response>((_, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))));
  expect(await fetchImage('https://x', { fetchFn: slow as typeof fetch, timeoutMs: 20 })).toBeNull();
});

// greeting-card: read PNG width/height from the IHDR chunk
const size = (png: Buffer) => ({ w: png.readUInt32BE(16), h: png.readUInt32BE(20) });
it('renders a 1024x450 PNG without images', async () => {
  const png = await renderGreetingCard({ title: 'Welcome alice', subtitle: 'Member #42', avatar: null, background: null });
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(size(png)).toEqual({ w: 1024, h: 450 });
});
it('ignores unreadable images and very long names', async () => {
  const png = await renderGreetingCard({ title: `Welcome ${'W'.repeat(200)}`, subtitle: 'Member #1', avatar: Buffer.from('nope'), background: Buffer.from('nope') });
  expect(size(png)).toEqual({ w: 1024, h: 450 });
});
it('uses a real background image', async () => {
  const bg = await renderGreetingCard({ title: 'a', subtitle: 'b', avatar: null, background: null }); // any valid PNG
  const png = await renderGreetingCard({ title: 'Welcome bob', subtitle: 'Member #2', avatar: bg, background: bg });
  expect(size(png)).toEqual({ w: 1024, h: 450 });
});
```

- [ ] **Step 2: `npm test` → FAIL** · **Step 3: `npm install @napi-rs/canvas`, implémenter** · **Step 4: `npm test`, build, lint → vert**
- [ ] **Step 5: Vérification visuelle** : écrire l'image d'un test dans le scratchpad (pas dans le dépôt) et la regarder ; noter dans le rapport si le texte s'affiche (les polices système sont utilisées).
- [ ] **Step 6: Commit** `feat(core): greeting card image generation`

---

### Task 3: Contenu des messages et règles d'attribution

**Files:**
- Create: `src/modules/welcome/template.ts`, `src/modules/welcome/greeting.ts`
- Test: `tests/modules/welcome/template.test.ts`, `tests/modules/welcome/greeting.test.ts`

**Interfaces:**
- Consumes: `GreetingConfig` (Task 1) ; `renderGreetingCard`, `fetchBackground`, `fetchImage` (Task 2) ; `truncate`.
- Produces (`template.ts`) :
  - `type TemplateVars = { userId: string; username: string; server: string; count: number }`
  - `renderTemplate(template: string, v: TemplateVars): string` — remplace toutes les occurrences de `{user}` → `<@id>`, `{username}`, `{server}`, `{count}` ; variables inconnues laissées telles quelles ; résultat tronqué à 2000.
- Produces (`greeting.ts`) :
  - `type GreetingKind = 'welcome' | 'goodbye' | 'boost'`
  - `type GreetingTarget = TemplateVars & { avatarUrl: string }`
  - `buildGreeting(kind: GreetingKind, cfg: GreetingConfig, t: GreetingTarget, deps?: { fetchAvatar?: (url: string) => Promise<Buffer | null>; fetchBg?: (url: string) => Promise<Buffer | null> }): Promise<{ content: string; files: { attachment: Buffer; name: 'greeting.png' }[]; allowedMentions: { users: string[] } }>` — `content` = gabarit du type rendu ; image seulement pour `welcome`/`goodbye` si l'option image du type est active : titre `Welcome {username}` / `Goodbye {username}`, sous-titre `Member #{count}` / `We now have {count} members` ; fond via `fetchBg` si configuré ; avatar via `fetchAvatar` ; `boost` = texte seul. Défauts : `fetchImage` / `fetchBackground`.
  - `assignableRoleIds(roleIds: string[], roles: Map<string, { position: number; managed: boolean }>, botTopPosition: number, guildId: string): string[]` — garde l'ordre ; exclut les rôles absents de `roles`, `managed`, `@everyone` (id = guildId) et ceux de position ≥ `botTopPosition`.
  - `autoroleTiming(member: { pending: boolean }): 'now' | 'on_screening_pass'`
  - `isNewBoost(oldPremiumSince: Date | null | undefined, newPremiumSince: Date | null): boolean` — vrai seulement si l'ancien est **connu et nul** (`null`) et le nouveau non nul ; `undefined` (membre partiel) → faux.

- [ ] **Step 1: Tests qui échouent**

```ts
const v = { userId: '1', username: 'alice', server: 'Cool', count: 42 };
expect(renderTemplate('Hi {user} ({username}) — {server} #{count} {user} {nope}', v)).toBe('Hi <@1> (alice) — Cool #42 <@1> {nope}');
expect(renderTemplate('{username}'.repeat(500), v).length).toBeLessThanOrEqual(2000);

const t = { ...v, avatarUrl: 'https://cdn/a.png' };
const noNet = { fetchAvatar: async () => null, fetchBg: async () => null };
it('welcome: renders content, attaches the card, pings only the member', async () => {
  const cfg = { ...getDefaults(), welcomeMessage: '@everyone <@&9> welcome {user}' };
  const p = await buildGreeting('welcome', cfg, t, noNet);
  expect(p.content).toBe('@everyone <@&9> welcome <@1>');
  expect(p.allowedMentions).toEqual({ users: ['1'] });
  expect(p.files).toHaveLength(1);
  expect(p.files[0]?.name).toBe('greeting.png');
});
it('no image when disabled, and boost is text only', async () => {
  expect((await buildGreeting('goodbye', { ...getDefaults(), goodbyeImage: false }, t, noNet)).files).toEqual([]);
  expect((await buildGreeting('boost', getDefaults(), t, noNet)).files).toEqual([]);
});
it('still builds the card when the background fails', async () => {
  const p = await buildGreeting('welcome', { ...getDefaults(), welcomeBackground: 'https://bad' }, t, noNet);
  expect(p.files).toHaveLength(1);
});
// getDefaults() = getGreetingConfig(createDb(':memory:'), 'g')

const roles = new Map([['g', { position: 0, managed: false }], ['low', { position: 1, managed: false }], ['high', { position: 9, managed: false }], ['bot', { position: 3, managed: true }]]);
expect(assignableRoleIds(['high', 'low', 'gone', 'bot', 'g'], roles, 5, 'g')).toEqual(['low']);
expect(autoroleTiming({ pending: true })).toBe('on_screening_pass');
expect(autoroleTiming({ pending: false })).toBe('now');
expect(isNewBoost(null, new Date())).toBe(true);
expect(isNewBoost(undefined, new Date())).toBe(false);
expect(isNewBoost(new Date(), new Date())).toBe(false);
expect(isNewBoost(null, null)).toBe(false);
```

- [ ] **Step 2: `npm test` → FAIL** · **Step 3: implémenter** · **Step 4: `npm test`, build, lint → vert**
- [ ] **Step 5: Commit** `feat(welcome): greeting content and auto role rules`

---

### Task 4: Commandes et événements

**Files:**
- Create: `src/modules/welcome/index.ts`
- Modify: `src/core/permissions.ts`, `src/modules/index.ts`, `tests/modules/index.test.ts`

**Interfaces:**
- Consumes: tout ce qui précède.
- Produces: `welcomeModule: Module`.
  - **`/welcome`** sous-commandes : `channel channel?` (salon texte/annonces ; absent = bienvenue désactivée) ; `message text` (≤ 1500) ; groupe `image` → `enable`, `disable` ; `background url?` (http(s), ≤ 500 ; absent = couleur par défaut ; sinon `fetchImage` doit réussir, sinon `UserError('I could not load that image.')`) ; groupe `autorole` → `add role`, `remove role` ; `dm message?` (≤ 1500 ; absent = MP désactivé) ; `test`.
  - **`/goodbye`** : `channel`, `message`, groupe `image` `enable|disable`, `background`, `test` (mêmes règles).
  - **`/boost`** : `channel channel?`, `message text`, `test`.
  - `autorole add` refuse : `@everyone` / rôle géré → `"This role can't be given automatically."` ; position ≥ rôle le plus haut du bot → `"This role is above my highest role."` ; le bot sans `ManageRoles` → `"I need the Manage Roles permission."`.
  - `channel` vérifie que le bot peut `ViewChannel` + `SendMessages` + `AttachFiles` + `EmbedLinks` dans le salon, sinon `"I can't send messages in that channel."`.
  - Réponses de succès (éphémères), exemples exacts : `Welcome channel set to <#id>.`, `Welcome messages disabled.`, `Welcome message updated.`, `Welcome image enabled.`/`disabled.`, `Background updated.`/`Background reset to the default color.`, `Auto role added: <@&id>.`/`removed`, `Welcome DM updated.`/`Welcome DM disabled.` ; même forme pour `Goodbye …` et `Boost …`.
  - `test` : réponse **éphémère** contenant le message rendu pour l'auteur de la commande (+ image si active) ; pour `/welcome test`, l'aperçu du MP en plus si configuré ; ne poste rien dans le salon et ne donne aucun rôle ; si le salon n'est pas configuré, ajoute la ligne `Note: no channel is set, so nothing will be sent.`
  - **Événements** :
    - `guildMemberAdd` : ignore les bots ; envoie la bienvenue dans le salon si configuré ; MP si configuré (échec silencieux) ; rôles auto selon `autoroleTiming` (`assignableRoleIds`, raison d'audit `Auto role`).
    - `guildMemberUpdate` : si `old.pending === true` et `new.pending === false` → rôles auto ; si `isNewBoost(old.premiumSince, new.premiumSince)` et salon boost configuré → remerciement.
    - `guildMemberRemove` : ignore les bots ; au revoir si configuré (le membre peut être partiel : utiliser `member.user`).
    - Le compteur `{count}` = `guild.memberCount`. Toute erreur d'envoi / d'attribution → `ctx.logger.warn({ err, guildId }, '…')`, jamais propagée.
  - `COMMAND_ACCESS` : `welcome`, `goodbye`, `boost` → `{ level: 'admin', native: PermissionFlagsBits.ManageGuild }`.

- [ ] **Step 1: Mettre à jour `tests/modules/index.test.ts`** (ajouter `welcome`, `goodbye`, `boost` ; 20 commandes slash) → FAIL
- [ ] **Step 2: Implémenter `index.ts`, `COMMAND_ACCESS`, enregistrer `welcomeModule`**
- [ ] **Step 3: `npm test`, build, lint → vert, sans avertissement**
- [ ] **Step 4: Vérification manuelle (token requis, sinon NON vérifié)** : arrivée/départ avec et sans image, fond cassé, gabarit avec `@everyone`, rôle auto au-dessus du bot, membre avec validation des règles, MP fermés, boost, les trois `test`.
- [ ] **Step 5: Commit** `feat(welcome): /welcome, /goodbye, /boost and member events`

---

## Après ce plan

Branche `feat/bienvenue-depart-boosts`, relecture finale, fusion dans `main`, mise à jour de `docs/RECAP.md`. Étape suivante §9 : rôles (panneaux, réactions, `/color`).
