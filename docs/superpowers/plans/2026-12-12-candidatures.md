# Candidatures — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Candidatures staff : un admin crée une candidature (jusqu'à 5 questions, salon des réponses, rôle donné si accepté) et poste un panneau « Apply » ; le membre remplit un formulaire Discord ; sa réponse arrive dans le salon staff avec les boutons Accept / Reject (raison facultative) ; le candidat est prévenu en MP et reçoit le rôle s'il est accepté — étape 8 de la §9 de la conception.

**Architecture:** Tout vit dans `src/modules/applications` : `store.ts` (accès BDD), `rules.ts` (règles et rendus purs : formulaire, lecture des réponses, embed, texte des MP, panneau), `apply.ts` (bouton « Apply » → formulaire → envoi au staff), `decide.ts` (Accept / Reject → raison → décision, rôle, MP, mise à jour du message), `commands.ts` (`/application`), `events.ts` (nettoyage), `index.ts`. Comme pour les tickets, l'envoi réserve la candidature dans **une** transaction SQLite synchrone avant de poster le message staff, et la décision passe de `pending` à `accepted`/`rejected` par une mise à jour conditionnelle : deux clics simultanés ne produisent qu'une candidature ou qu'une décision. `parseId` (aujourd'hui dans `tickets/rules.ts`) passe dans `src/core/parse.ts` pour être partagé.

**Tech Stack:** Node ≥ 22, TypeScript strict ESM (imports relatifs en `.js`), discord.js 14.28, better-sqlite3 + drizzle (migration via `npm run db:generate`, jamais écrite à la main), Vitest, Biome. Aucune nouvelle dépendance.

**Spec:** `docs/superpowers/specs/2026-12-10-bot-discord-design.md` (§7.0, §7.10)

## Global Constraints

- **Tout en anglais** : commandes, options, réponses, embeds, boutons, formulaires, MP, logs console, commentaires, tests. Seul le README est en français.
- Commandes de la §7.0 : `/application create` `question add` `panel` `list` `delete`. Ce plan ajoute `/application edit`, `question remove` et `view` (configuration nécessaire, même accès).
- Commandes : `setContexts(InteractionContextType.Guild)`, pas de `setDefaultMemberPermissions`. `COMMAND_ACCESS.application` → `{ level: 'admin', native: PermissionFlagsBits.ManageGuild }`.
- **Qui décide** : un membre qui a le niveau `moderator` du bot (`hasLevel` : rôles modérateur/admin du bot, Administrateur, propriétaire). Sinon → `'Only staff can review applications.'`.
- **Valeurs de la conception** : au plus **5** questions (limite des formulaires Discord) ; **une seule candidature en attente par personne et par serveur**, toutes candidatures confondues (même règle que les tickets) ; raison facultative ; MP au candidat ; rôle donné si accepté.
- **Limites Discord retenues** : question ≤ **45** caractères (libellé d'un champ de formulaire) ; réponse ≤ **1000** caractères (champ d'embed ≤ 1024) ; raison ≤ **500** ; nom ≤ **45** (titre de formulaire) ; au plus **25** candidatures par serveur.
- **Rôle donné** : mêmes règles que les étapes 5–6. À la configuration, `checkRoleForSetup` (`src/core/role-setup.ts`). Au moment d'accepter, `assignableIn` (`src/core/assignable-roles.ts`) : un rôle devenu dangereux ou passé au-dessus du bot n'est **pas** donné, et le staff en est averti.
- Réponses de configuration et messages d'erreur : éphémères ; erreurs attendues = `UserError` ; erreurs d'API → `mapApiError`.
- Mentions : **aucune** ping nulle part (`allowedMentions: { parse: [] }` sur tous les messages) ; le candidat apparaît en `<@id>` dans l'embed staff.
- Un événement ne lance jamais d'erreur : échec → `ctx.logger.warn`.
- Les modules n'importent que `src/core` et `src/db`.
- `npm ci` dépend de `.npmrc` (`ignore-scripts=true`) ; ne pas le retirer.

## Review Focus

1. **Double envoi du formulaire** (deux onglets, double clic) → une seule candidature et un seul message staff ; la seconde reçoit `You already have a pending application. Wait for the staff to answer it.` (Task 1 `reserveSubmission`.)
2. **Deux membres du staff décident en même temps** (l'un accepte, l'autre refuse) → une seule décision appliquée ; l'autre reçoit `This application has already been handled.` (Task 1 `decideSubmission` ; Task 5.)
3. **Message staff ou salon des réponses supprimé** → la candidature en attente passe à `cancelled` et le membre peut repostuler. (Task 1 `cancelByMessage`/`cancelByChannel` ; Task 5 événements.)
4. **Candidat parti du serveur ou MP fermés au moment de la décision** → la décision est enregistrée et le message staff mis à jour ; le staff lit `The member is no longer on the server.` et/ou `I couldn't DM the member.` (Task 5.)
5. **Rôle supprimé ou devenu non attribuable entre la configuration et l'acceptation** → la candidature est acceptée sans rôle et le staff lit `The role could not be given: <raison>.` ; un rôle supprimé est retiré de la candidature (`roleDelete`). (Tasks 2, 5.)

---

## File Structure

```
src/core/parse.ts                       + parseId (déplacé depuis tickets/rules.ts)
src/modules/tickets/rules.ts, index.ts  importent parseId depuis src/core/parse.ts
src/db/schema.ts                        + application, applicationSubmission
drizzle/0007_*.sql                      migration générée
src/modules/applications/store.ts       accès BDD
src/modules/applications/rules.ts       règles et rendus purs
src/modules/applications/apply.ts       Apply → formulaire → message staff
src/modules/applications/decide.ts      Accept / Reject → décision
src/modules/applications/commands.ts    /application
src/modules/applications/events.ts      nettoyage
src/modules/applications/index.ts       applicationsModule (préfixe de composants `application`)
src/core/permissions.ts                 + application
src/modules/index.ts                    + applicationsModule
README.md                               section « Candidatures » + limites
tests/core/parse.test.ts                + parseId
tests/modules/applications/store.test.ts, rules.test.ts
tests/modules/index.test.ts             29 commandes slash
```

---

### Task 1: Tables et accès aux données

**Files:**
- Modify: `src/db/schema.ts`, `drizzle/` (généré), `src/core/parse.ts`, `src/modules/tickets/rules.ts`, `src/modules/tickets/index.ts`
- Create: `src/modules/applications/store.ts`
- Test: `tests/modules/applications/store.test.ts`, `tests/core/parse.test.ts`, `tests/modules/tickets/rules.test.ts`

**Interfaces:**
- Produces (`src/core/parse.ts`) : `parseId(raw: string | undefined): number | null` — même code et mêmes tests que dans `tickets/rules.ts` (entier positif sûr, sans zéro en tête) ; `tickets` l'importe désormais d'ici (supprimer l'ancien export et déplacer ses tests dans `tests/core/parse.test.ts`).
- Produces (`schema.ts`), `guildId` text non nul, `createdAt` timestamp `$defaultFn` comme les autres tables :
  - `application` (`application`) : `id` PK auto ; `name` text non nul ; `channelId` text non nul (salon des réponses) ; `roleId` text nullable ; `questions` text non nul défaut `'[]'` (JSON `string[]`) ; index `(guildId)`.
  - `applicationSubmission` (`application_submission`) : `id` PK auto ; `applicationId` integer non nul ; `userId` text non nul ; `answers` text non nul (JSON `{ question: string; answer: string }[]`, copie des questions au moment de l'envoi) ; `status` text enum `['pending','accepted','rejected','cancelled']` défaut `'pending'` ; `channelId`, `messageId` text nullables ; `decidedBy` text nullable ; `reason` text nullable ; `decidedAt` timestamp nullable ; index unique `(messageId)` ; index `(guildId, userId, status)`.
- Produces (`store.ts`) — types `Application = { id; guildId; name; channelId; roleId: string | null; questions: string[] }`, `Submission = { id; guildId; applicationId; userId; answers: { question: string; answer: string }[]; status; channelId; messageId; decidedBy; reason; decidedAt; createdAt }` :
  - `listApplications(db, guildId): Application[]` (tri par `id`) ; `getApplication(db, guildId, id): Application | null` ; `findApplication(db, guildId, name): Application | null` (casse ASCII ignorée, espaces aux bouts retirés).
  - `addApplication(db, input: Omit<Application, 'id' | 'questions'>): Application` — nom vide après `trim` → `'The application name cannot be empty.'` ; déjà pris → `'An application with that name already exists.'` ; 25 déjà → `'You can have at most 25 applications.'`. Nom stocké sans espaces aux bouts.
  - `updateApplication(db, guildId, id, patch: Partial<Pick<Application, 'name' | 'channelId' | 'roleId'>>): Application` (mêmes contrôles de nom).
  - `removeApplication(db, guildId, id): boolean` — supprime aussi ses candidatures (même transaction).
  - `addQuestion(db, guildId, id, text): string[]` — `trim` ; vide → `'The question cannot be empty.'` ; 5 déjà → `'An application can have at most 5 questions.'`. `removeQuestion(db, guildId, id, position: number): string[]` (position 1–5) — absente → `'There is no question number N.'`.
  - `reserveSubmission(db, { guildId, applicationId, userId, answers }, now = new Date()): { ok: true; submission: Submission } | { ok: false; existing: Submission }` — **une transaction** : supprime d'abord les candidatures `pending` de ce membre sur ce serveur sans `messageId` créées il y a plus de **60 s** (envoi interrompu) ; s'il reste une `pending` de ce membre sur ce serveur → `{ ok: false, existing }` ; sinon insère.
  - `attachMessage(db, id, channelId, messageId): boolean` (false si la ligne n'existe plus) ; `deleteSubmission(db, id): void`.
  - `findPending(db, guildId, userId): Submission | null` ; `getSubmission(db, guildId, id): Submission | null`.
  - `decideSubmission(db, id, decision: { status: 'accepted' | 'rejected'; decidedBy: string; reason: string | null }, now = new Date()): boolean` — `UPDATE … WHERE id = ? AND status = 'pending'` ; false si déjà traitée.
  - `cancelByMessage(db, messageId): boolean` ; `cancelByChannel(db, channelId): number` (seulement les `pending`) ; `forgetRole(db, guildId, roleId): void` (`roleId` → null).

- [ ] **Step 1: Écrire les tests** (`createDb(':memory:')` comme `tests/modules/tickets/store.test.ts`) :
  - `reserveSubmission` deux fois pour le même membre → 2ᵉ `ok: false` avec `existing.id` du 1ᵉʳ ; même membre pour une **autre** candidature du même serveur → aussi `ok: false` ; autre membre, ou même membre sur un autre serveur → `ok: true`.
  - une `pending` sans `messageId` vieille de 61 s est purgée et la réservation réussit ; à 59 s elle bloque encore ; `attachMessage` sur la ligne purgée → `false`.
  - après `decideSubmission` (accepted) → nouvelle réservation `ok: true` ; `decideSubmission` deux fois → `true` puis `false` (le statut reste celui de la 1ʳᵉ décision).
  - `cancelByMessage` → `true` puis `false`, et libère le membre ; `cancelByChannel` n'annule que les `pending` de ce salon et renvoie leur nombre.
  - `addApplication` : `'Staff'` puis `' staff '` → erreur exacte ; `'   '` → erreur exacte ; 26ᵉ → erreur exacte.
  - `addQuestion` : 6ᵉ → erreur exacte ; `'  '` → erreur exacte ; `removeQuestion(…, 2)` retire la 2ᵉ et garde l'ordre ; position 6 → `'There is no question number 6.'`.
  - `removeApplication` supprime ses candidatures (`getSubmission` → null) ; `forgetRole` ne touche que le serveur donné.
  - `parseId` (dans `tests/core/parse.test.ts`) : `'42'` → 42 ; `'0'`, `'-1'`, `'01'`, `'1e3'`, `'abc'`, `''`, `undefined`, `'9999999999999999'` → null.
- [ ] **Step 2:** `npx vitest run tests/modules/applications tests/core/parse.test.ts` → FAIL.
- [ ] **Step 3:** Déplacer `parseId`, ajouter les tables, `npm run db:generate`, écrire `store.ts`.
- [ ] **Step 4:** `npm test && npm run build && npm run lint` → vert, 0 avertissement.
- [ ] **Step 5: Commit** — `feat(applications): application storage`

---

### Task 2: Règles et rendus purs

**Files:**
- Create: `src/modules/applications/rules.ts`
- Test: `tests/modules/applications/rules.test.ts`

**Interfaces:**
- Consumes : `Application`, `Submission` (Task 1) ; `truncate` (`src/core/text.ts`) ; `COLORS` (`src/core/embeds.ts`).
- Produces :
  - Constantes `MAX_QUESTIONS = 5`, `QUESTION_MAX = 45`, `ANSWER_MAX = 1000`, `REASON_MAX = 500`, `NAME_MAX = 45`, `MAX_APPLICATIONS = 25`.
  - `applicationModal(app: Pick<Application, 'id' | 'name' | 'questions'>): ModalBuilder` — customId `application:submit:<id>`, titre = nom ; un champ par question : customId `q0`…`q4`, libellé = question, style `Paragraph`, requis, `maxLength` 1000.
  - `readAnswers(questions: string[], getField: (customId: string) => string): { question: string; answer: string }[]` — réponses `trim` ; une réponse vide → `UserError('Please answer every question.')`.
  - `reasonModal(kind: 'accept' | 'reject', submissionId: number): ModalBuilder` — customId `application:<kind>-reason:<id>`, titre `Accept application` / `Reject application`, un champ `reason` (`Reason (optional)`, `Paragraph`, **facultatif**, `maxLength` 500).
  - `submissionEmbed(input: { appName: string; userId: string; userTag: string; avatarUrl: string; answers: { question: string; answer: string }[]; submissionId: number; decision?: { status: 'accepted' | 'rejected'; byId: string; reason: string | null } })` → `APIEmbed` : titre `Application: <name>`, auteur = `userTag` + avatar, description `<@userId> (userId)`, un champ par réponse (nom = question, valeur = réponse), pied `Submission #<id>` ; couleur `COLORS.info` en attente, `COLORS.success` acceptée, `COLORS.error` refusée ; avec `decision` : champ `Decision` = `Accepted by <@id>` / `Rejected by <@id>` + `\nReason: <raison>` si présente.
  - `reviewButtons(submissionId: number)` → une rangée : `Accept` (vert, `application:accept:<id>`) et `Reject` (rouge, `application:reject:<id>`).
  - `decisionDm(input: { status: 'accepted' | 'rejected'; appName: string; guildName: string; reason: string | null }): string` — `Your application "<name>" on <server> was accepted.` / `… was rejected.`, puis `\nReason: <raison>` si présente.
  - `applicationPanel(app: Pick<Application, 'id' | 'name'>, description: string | null)` → `{ embeds, components }` : embed `COLORS.info`, titre = nom, description = `description` ou `'Click the button below to apply.'` ; bouton vert `Apply` (`application:apply:<id>`).

- [ ] **Step 1: Écrire les tests** :
  - `applicationModal` (via `toJSON()`) : 3 questions → 3 champs `q0`–`q2`, libellés dans l'ordre, requis, `max_length` 1000, customId `application:submit:7`.
  - `readAnswers` : renvoie les paires dans l'ordre, réponses sans espaces aux bouts ; une réponse `'   '` → erreur exacte.
  - `reasonModal('reject', 3)` : customId `application:reject-reason:3`, champ `reason` non requis, `max_length` 500.
  - `submissionEmbed` : en attente → couleur info, pied `Submission #12`, champs = réponses ; acceptée avec raison → couleur succès, champ `Decision` = `'Accepted by <@9>\nReason: Welcome'` ; refusée sans raison → `'Rejected by <@9>'`.
  - `decisionDm` : les deux phrases exactes, avec et sans raison.
  - `applicationPanel` : description par défaut exacte ; bouton `application:apply:4`.
- [ ] **Step 2:** test → FAIL. **Step 3:** écrire `rules.ts`. **Step 4:** test → PASS, `npm run lint` → 0.
- [ ] **Step 5: Commit** — `feat(applications): application rules`

---

### Task 3: `/application` et panneau

**Files:**
- Create: `src/modules/applications/commands.ts`, `src/modules/applications/index.ts`
- Modify: `src/core/permissions.ts` (+ `application`), `src/modules/index.ts` (+ `applicationsModule`), `tests/modules/index.test.ts`

**Interfaces:**
- Consumes : Tasks 1–2 ; `checkRoleForSetup` ; `mapApiError` ; `successEmbed`, `infoEmbed`.
- Produces : `applicationsModule: Module` (`name: 'applications'`, `commands: [applicationCommand]`, `components: [{ prefix: 'application', … }]`) ; le routeur des composants est laissé vide ici (Tasks 4–5).

**`/application`** (accès `application`, réponses éphémères ; `application` = nom de la candidature, inconnu → `'No application with that name.'`) :

| Sous-commande | Options | Effet |
|---|---|---|
| `create` | `name` (1–45), `channel` (texte/annonces), `role?` | le bot doit voir, écrire et intégrer des liens dans `channel` (`"I can't send messages in that channel."`) ; `role` passe `checkRoleForSetup` ; `addApplication` ; réponse rappelle d'ajouter des questions avec `/application question add` |
| `edit` | `application`, `name?`, `channel?`, `role?`, `remove_role?` (booléen) | mêmes contrôles ; `role` et `remove_role` ensemble → `'Pick a role or remove it, not both.'` ; rien à changer → `'Nothing to change.'` |
| `question add` | `application`, `question` (1–45) | `addQuestion` ; réponse liste les questions numérotées |
| `question remove` | `application`, `number` (1–5) | `removeQuestion` ; même réponse |
| `panel` | `application`, `channel`, `description?` (1–1000) | aucune question → `'Add at least one question first with /application question add.'` ; mêmes contrôles de salon ; envoie `applicationPanel` |
| `view` | `application` | embed : nom, salon des réponses, rôle (ou `none`), questions numérotées |
| `list` | — | une ligne par candidature : `name` — `N questions` — `<#salon>` ; aucune → `'No applications yet.'` |
| `delete` | `application` | `removeApplication` ; réponse rappelle que les panneaux existants ne marchent plus et peuvent être supprimés |

- [ ] **Step 1:** Brancher `applicationsModule`, ajouter `COMMAND_ACCESS.application` ; dans `tests/modules/index.test.ts` : `application` présent, **29** commandes slash, `COMMAND_ACCESS.application` = `{ level: 'admin', native: PermissionFlagsBits.ManageGuild }` → FAIL.
- [ ] **Step 2:** Écrire `commands.ts` et `index.ts`.
- [ ] **Step 3:** `npm test && npm run build && npm run lint` → vert, 0 avertissement.
- [ ] **Step 4: Commit** — `feat(applications): /application and panel`

---

### Task 4: Postuler

**Files:**
- Create: `src/modules/applications/apply.ts`
- Modify: `src/modules/applications/index.ts`

**Interfaces:**
- Consumes : Tasks 1–3.
- Produces :
  - `startApplication(i: ButtonInteraction, ctx, applicationId: number)` (bouton `application:apply:<id>`) — **pas de `deferReply`** (un formulaire doit être la première réponse) : candidature introuvable dans ce serveur → `'This application no longer exists.'` ; aucune question → `'This application is not ready yet.'` ; `findPending` → `'You already have a pending application. Wait for the staff to answer it.'` ; le membre a déjà le rôle → `'You already have the role for this application.'` ; sinon `showModal(applicationModal(app))`.
  - `submitApplication(i: ModalSubmitInteraction, ctx, applicationId: number)` (formulaire `application:submit:<id>`) : `deferReply` éphémère ; candidature introuvable → même message ; `readAnswers` avec les questions **actuelles** (une question ajoutée/retirée entre-temps → `'This application changed while you were filling it in. Please apply again.'` si le nombre de champs reçus diffère) ; `reserveSubmission` (refus → message de pending ci-dessus) ; salon des réponses introuvable ou envoi impossible → `deleteSubmission` puis `"The staff channel for this application is unavailable. Please tell an admin."` ; message staff = `submissionEmbed` + `reviewButtons`, `allowedMentions: { parse: [] }` ; `attachMessage` faux → supprimer le message posté et `'Something went wrong while sending your application. Please try again.'` ; sinon `'Your application has been sent. You will get a DM when the staff answers.'`.

- [ ] **Step 1:** Router `apply` (bouton) et `submit` (formulaire) dans `index.ts` avec `parseId` ; id invalide → ignorer.
- [ ] **Step 2:** Écrire `apply.ts`.
- [ ] **Step 3:** `npm test && npm run build && npm run lint` → vert, 0 avertissement.
- [ ] **Step 4: Commit** — `feat(applications): apply flow`

---

### Task 5: Décision, événements, README

**Files:**
- Create: `src/modules/applications/decide.ts`, `src/modules/applications/events.ts`
- Modify: `src/modules/applications/index.ts`, `README.md`

**Interfaces:**
- Consumes : Tasks 1–4 ; `actorFromInteraction` (`src/core/registry.ts`) ; `getGuildConfig` (`src/db/guild-config.ts`) ; `hasLevel` ; `assignableIn`.
- Produces (`decide.ts`) :
  - `askDecision(i: ButtonInteraction, ctx, kind: 'accept' | 'reject', submissionId: number)` (boutons `application:accept|reject:<id>`) : pas staff → `'Only staff can review applications.'` ; `getSubmission(i.guildId, id)` absente → `'This application no longer exists.'` ; plus `pending` → `'This application has already been handled.'` ; sinon `showModal(reasonModal(kind, id))`.
  - `decide(i: ModalSubmitInteraction, ctx, kind, submissionId)` (formulaire `application:<kind>-reason:<id>`) : revérifie staff ; `deferReply` éphémère ; raison `trim`, vide → `null` ; `decideSubmission` faux → `'This application has already been handled.'`. Puis, chaque étape protégée (échec → note pour le staff + `logger.warn`, on continue) :
    1. si acceptée et `roleId` : membre introuvable → note `The member is no longer on the server.` ; rôle absent de `assignableIn` → note `The role could not be given: it no longer exists or I can't give it.` ; sinon `member.roles.add(roleId, 'Application accepted')` (échec → même note) ;
    2. MP `decisionDm(...)` (échec → note `I couldn't DM the member.`) ;
    3. message staff modifié : `submissionEmbed` avec `decision`, boutons retirés (échec → `logger.warn` seulement).
    Réponse au staff : `'Application accepted.'` / `'Application rejected.'` suivi des notes, une par ligne.
- Produces (`events.ts`) : `messageDelete` → `cancelByMessage` ; `channelDelete` → `cancelByChannel` ; `roleDelete` → `forgetRole`.

**README** : section « Candidatures » (créer, ajouter les questions, poster le panneau, qui peut accepter, une candidature en attente par personne) ; « Limites connues » : questions de 45 caractères maximum (limite Discord) ; un panneau d'une candidature supprimée reste affiché (son bouton répond que la candidature n'existe plus) ; un membre refusé peut repostuler tout de suite.

- [ ] **Step 1:** Router `accept`, `reject` (boutons) et `accept-reason`, `reject-reason` (formulaires) dans `index.ts` ; brancher `events`.
- [ ] **Step 2:** Écrire `decide.ts`, `events.ts`, README.
- [ ] **Step 3:** `npm test && npm run build && npm run lint` → vert, 0 avertissement.
- [ ] **Step 4: Commit** — `feat(applications): review, events and README`
