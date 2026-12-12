# Réponses automatiques et automatisations — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Étape 14 de la §9 de la conception :
- **Réponses automatiques** (`/autoresponse`) : le bot répond, ou réagit, quand un message contient un texte choisi.
- **Automatisations** (`/automation`) : des règles « déclencheur → jusqu'à 3 conditions → jusqu'à 3 actions ».

**Architecture:** deux modules, `src/modules/autoresponder` et `src/modules/automations`. Chacun a :
- `store.ts` : les tables ;
- `rules.ts` : la logique pure, testée ;
- `commands.ts` : les commandes ;
- `events.ts` : les événements ;
- `index.ts`.

Deux petits utilitaires passent dans `src/core` parce que les deux modules et le module rôles en ont besoin, et qu'un module n'importe jamais un autre module :
- la lecture d'emoji (déplacée de `roles/panel.ts`) ;
- le remplacement de `{user}` et `{server}`.

**Tech Stack:** Node ≥ 22, TypeScript strict ESM (imports relatifs en `.js`), discord.js 14.28, better-sqlite3 + drizzle (migration via `npm run db:generate`, jamais à la main), Vitest, Biome. Aucune nouvelle dépendance.

**Spec:** `docs/superpowers/specs/2026-12-10-bot-discord-design.md` (§7.0, §7.16, §7.17)

## Global Constraints

- **Langue :** tout est en anglais (commandes, options, réponses, logs, commentaires, tests). Seul le README est en français (UTF-8).
- **Commandes (§7.0) :**
  - `/autoresponse add|list|remove`
  - `/automation create|condition|action|list|enable|disable|delete`
  - Toutes ont `setContexts(InteractionContextType.Guild)` et aucune n'a `setDefaultMemberPermissions`.
- **Accès** (`COMMAND_ACCESS`) : `autoresponse` et `automation` → `{ level: 'admin', native: PermissionFlagsBits.ManageGuild }`. Le projet passe à **37 commandes slash**.
- **Variables de texte** (réponses et messages d'action) : `{user}` → `<@id>`, `{server}` → nom du serveur. Le texte final est coupé à 2000 caractères.
- **Mentions :**
  - `allowedMentions: { parse: [], users: [<id du membre concerné>] }` : seul le membre qui a déclenché peut être notifié, jamais @everyone ni un rôle.
  - Réponses de commande : éphémères, `allowedMentions: { parse: [] }`.
- **Déclencheurs ignorés :** les bots et les webhooks ne déclenchent jamais rien, ni réponse automatique ni automatisation.
- **Réponses automatiques (§7.16) :**
  - `add trigger:(1–100) mode:(contains|exact|starts-with) [response:(1–2000)] [reaction:emoji]`. Il faut exactement un des deux, `response` ou `reaction`, sinon `UserError('Give either a response or a reaction.')`.
  - Comparaison insensible à la casse, sur le texte sans espaces au début et à la fin.
  - Seule la **première** réponse qui correspond (plus petit id) s'applique.
  - Anti-boucle : **1 déclenchement / 10 s par salon**.
  - **50** réponses max par serveur.
  - La réponse est envoyée dans le salon avec `channel.send`, pas en réponse au message.
- **Automatisations (§7.17) :**
  - 1 déclencheur, **3 conditions max**, **3 actions max**, **25 automatisations max** par serveur.
  - Le nom fait 1 à 50 caractères et est unique par serveur, sans tenir compte de la casse.
  - Une automatisation est créée **désactivée** : on ajoute conditions et actions, puis `/automation enable`.
  - `enable` refuse une automatisation sans action : `UserError('Add at least one action first.')`.
- **Garde-fou contre les boucles :** une même automatisation s'exécute au plus **1 fois par membre toutes les 5 s**.
- **Actions sur les rôles :**
  - à l'ajout, mêmes contrôles que les panneaux de rôles (`checkRoleForSetup`) ;
  - à l'exécution, le rôle doit encore être attribuable (`assignableRoleIds`), sinon `warn` et on passe à l'action suivante.
- **Action timeout :**
  - 60 s à 28 jours ;
  - seulement si `member.moderatable` ;
  - crée un cas de modération (`createCase`, type `timeout`, modérateur = le bot, raison `Automation: <name>`), comme l'AutoMod.
- **Erreurs :**
  - Chaque action qui échoue donne un `ctx.logger.warn`, puis on passe à la suivante.
  - Un événement ne lance jamais d'exception.
  - Les erreurs attendues sont des `UserError`.
- **Imports :** les modules n'importent que `src/core` et `src/db`.
- **`.npmrc` :** il garde `ignore-scripts=true`.

## Review Focus

1. **Boucle entre automatisations.** Exemple : A donne un rôle quand B le retire, et l'inverse. Le garde-fou de 5 s par automatisation et par membre limite la boucle à une exécution toutes les 5 s, sans emballement. (Task 3, test de `createRunGate`.)
2. **Réponse automatique qui se déclenche elle-même.** Exemple : la réponse contient le déclencheur. Le bot ignore ses propres messages, et le salon a un délai de 10 s. (Task 1.)
3. **Condition ou action qui n'a pas de sens pour le déclencheur.** Exemples : « message contient » sur « arrivée d'un membre », « supprimer le message » sur « entrée en vocal ». C'est refusé à l'ajout, avec un message clair. (Task 2, tests de `conditionAllowed` et `actionAllowed`.)
4. **Rôle ou salon supprimé après la création d'une automatisation.** L'action échoue avec un `warn`, et les autres actions continuent. (Task 3.)
5. **Un admin tente de faire donner un rôle dangereux ou plus haut que le sien.** C'est refusé à l'ajout de l'action. (Task 3, via `checkRoleForSetup`.)

---

## File Structure

```
src/core/emoji.ts                       parseEmojiInput, reactionKey (déplacés de roles/panel.ts)
src/core/text.ts                        + fillVariables
src/modules/roles/*                     importe désormais ../../core/emoji.js
src/db/schema.ts                        + autoresponse, automation
drizzle/0015_*.sql                      migration générée
src/modules/autoresponder/{store,rules,commands,events,index}.ts
src/modules/automations/{store,rules,commands,engine,events,index}.ts
src/core/permissions.ts                 + autoresponse, automation
src/modules/index.ts                    + autoresponderModule, automationsModule
README.md                               sections « Réponses automatiques » et « Automatisations » + limites
tests/core/emoji.test.ts (déplacé depuis panel.test.ts), tests/core/text.test.ts
tests/modules/autoresponder/{store,rules}.test.ts
tests/modules/automations/{store,rules}.test.ts
tests/modules/index.test.ts             37 commandes
```

---

### Task 1: Utilitaires partagés et réponses automatiques

**Files:**
- Create: `src/core/emoji.ts`, `src/modules/autoresponder/{store,rules,commands,events,index}.ts`, `tests/modules/autoresponder/{store,rules}.test.ts`
- Modify:
  - `src/core/text.ts` ;
  - `src/modules/roles/panel.ts` et ses importateurs ;
  - `tests/modules/roles/panel.test.ts`, en déplaçant les tests d'emoji vers `tests/core/emoji.test.ts` ;
  - `src/db/schema.ts`, `drizzle/` (généré) ;
  - `src/core/permissions.ts`, `src/modules/index.ts`, `tests/modules/index.test.ts`.

**Interfaces:**
- Produces :
  - **`src/core/emoji.ts` :** `parseEmojiInput` et `reactionKey`, déplacés tels quels. `roles` les importe de là ; on ne garde pas de ré-export dans `panel.ts`.
  - **`src/core/text.ts` :** `fillVariables(text: string, v: { userId: string; server: string }): string`, qui remplace `{user}` et `{server}` en une seule passe, laisse les autres accolades intactes et coupe à 2000 caractères (`truncate`).
  - **Table `autoresponse`** (`autoresponse`) : `id` integer PK auto, `guildId` text, `trigger` text, `mode` text enum `['contains','exact','starts-with']`, `response` text nullable, `reaction` text nullable.
  - **`store.ts`** : `MAX_AUTORESPONSES = 50`, avec les fonctions :
    - `addAutoresponse(db, input): number`, qui renvoie l'id et lance `UserError('You can have at most 50 auto-responses.')` au-delà de la limite ;
    - `listAutoresponses(db, guildId)`, triée par id ;
    - `removeAutoresponse(db, guildId, id): boolean`.
  - **`rules.ts` :**
    - `type AutoresponseMode = 'contains' | 'exact' | 'starts-with'` ;
    - `matchesTrigger(content: string, trigger: string, mode: AutoresponseMode): boolean`, sans tenir compte de la casse, sur les deux textes sans espaces au début et à la fin ;
    - `findAutoresponse<T extends { trigger: string; mode: AutoresponseMode }>(rows: T[], content: string): T | null`, qui renvoie la première ligne qui correspond.
- `/autoresponse` :
  - `add trigger: mode: [response:] [reaction:]` → `` Auto-response #${id} added. `` La réaction est validée avec `parseEmojiInput` (`UserError('Invalid emoji.')`).
  - `list` : embed avec une ligne par réponse, `` `#id` · mode · "trigger" → response ou réaction ``, chaque ligne coupée à 100 caractères. S'il n'y en a aucune : `No auto-responses yet.`
  - `remove id:` → `` Auto-response #${id} removed. `` ou `UserError('Auto-response not found.')`.
- `events.ts`, sur `messageCreate` :
  - on ignore un message hors serveur, d'un bot ou d'un webhook ;
  - on cherche la réponse, puis on applique le délai de 10 s par salon (`createCooldown(10_000)`, clé `channelId`) ;
  - on envoie `fillVariables(response, …)` ou on fait `message.react(reaction)` ;
  - tout se passe dans un `try`, avec un `warn` en cas d'échec.

- [ ] **Step 1: Tests**
  - **`fillVariables` :** les deux variables sont remplacées ; `{other}` reste tel quel ; le résultat fait au plus 2000 caractères.
  - **`matchesTrigger` :** chaque mode, la casse, les espaces au début et à la fin ; `exact` ne correspond pas à un texte plus long.
  - **`findAutoresponse` :** renvoie la plus ancienne ligne qui correspond, ou `null`.
  - **Store :** la 51e réponse lance une erreur ; un autre serveur ne compte pas dans la limite ; `remove` ne touche pas un autre serveur.
  - **Index :** 36 commandes, avec l'accès de `autoresponse`.
  - **Emoji :** les tests déplacés vers `tests/core/emoji.test.ts` passent.
- [ ] **Step 2: Lancer** → échec.
- [ ] **Step 3: Implémenter.** Faire `npm run db:generate` puis `npx biome format --write drizzle`.
- [ ] **Step 4: `npm test && npm run build && npm run lint`** → tout passe.
- [ ] **Step 5: Commit** `feat(autoresponder): auto-responses`

### Task 2: Automatisations — tables et logique pure

**Files:**
- Create: `src/modules/automations/store.ts`, `src/modules/automations/rules.ts`, `tests/modules/automations/{store,rules}.test.ts`
- Modify: `src/db/schema.ts`, `drizzle/` (généré)

**Interfaces:**
- Produces (`rules.ts`) :
  - `type Trigger = 'message' | 'reaction' | 'role-added' | 'role-removed' | 'voice-join' | 'voice-leave' | 'member-join'` (`TRIGGERS` en tuple).
  - `type Condition =` `{ type: 'channel'; channelId }` | `{ type: 'has-role'; roleId }` | `{ type: 'lacks-role'; roleId }` | `{ type: 'contains'; text }` | `{ type: 'emoji'; emoji }`.
  - `type Action =` `{ type: 'send'; channelId; text }` | `{ type: 'dm'; text }` | `{ type: 'add-role'; roleId }` | `{ type: 'remove-role'; roleId }` | `{ type: 'react'; emoji }` | `{ type: 'delete' }` | `{ type: 'timeout'; seconds }`.
  - `MAX_CONDITIONS = 3`, `MAX_ACTIONS = 3`, `RUN_GATE_MS = 5_000`.
  - `conditionAllowed(trigger, type): boolean` :
    - `channel` : pour `message`, `reaction`, `voice-join` et `voice-leave` (le salon vocal concerné) ;
    - `has-role` et `lacks-role` : pour tous les déclencheurs ;
    - `contains` : pour `message` seulement ;
    - `emoji` : pour `reaction` seulement.
  - `actionAllowed(trigger, type): boolean` : `react` et `delete` seulement pour `message` et `reaction` ; toutes les autres actions pour tous les déclencheurs.
  - `type Facts = { channelId: string | null; roleIds: ReadonlySet<string>; content: string | null; emojiKey: string | null }`.
  - `conditionsMet(conditions: Condition[], facts: Facts): boolean` : ET logique ; liste vide → vrai ; `contains` est insensible à la casse ; `emoji` compare `reactionKey` avec la clé de `parseEmojiInput`.
  - `parseConditions(json: string): Condition[]` et `parseActions(json: string): Action[]` : renvoient `[]` sur un JSON invalide et ignorent les éléments mal formés.
- Produces (table `automation`, `store.ts`) :
  - Colonnes : `id` PK auto ; `guildId` ; `name` ; `trigger` text enum `TRIGGERS` ; `triggerRoleId` text nullable ; `enabled` boolean, `false` par défaut ; `conditions` text `'[]'` ; `actions` text `'[]'`. Index unique sur (`guildId`, `name`).
  - `MAX_AUTOMATIONS = 25`.
  - Fonctions :
    - `createAutomation(db, { guildId, name, trigger, triggerRoleId }): void`
      - `UserError('An automation with this name already exists.')` si le nom existe déjà (sans tenir compte de la casse : on stocke le nom tel quel et on compare avec `lower()`) ;
      - `UserError('You can have at most 25 automations.')` au-delà de 25.
    - `getAutomation(db, guildId, name)` → ligne avec `conditions` et `actions` déjà lues, ou `null` (nom sans tenir compte de la casse).
    - `addCondition(db, guildId, name, c)` et `addAction(db, guildId, name, a)` : `UserError('An automation can have at most 3 conditions.')` / `'... 3 actions.'`.
    - `setEnabled(db, guildId, name, on)`.
    - `deleteAutomation(db, guildId, name): boolean`.
    - `listAutomations(db, guildId)`.
    - `enabledFor(db, guildId, trigger)` : les automatisations actives pour ce déclencheur, déjà lues.
  - Un nom introuvable donne `UserError('Automation not found.')` dans `addCondition`, `addAction` et `setEnabled`.

- [ ] **Step 1: Tests :**
  - **`conditionAllowed` et `actionAllowed` :** tout le tableau des combinaisons.
  - **`conditionsMet` :** chaque type ; ET logique ; liste vide ; casse de `contains` ; emoji personnalisé `<:x:123>` contre la clé `123`.
  - **`parseConditions` et `parseActions` :** sur un JSON corrompu ou un élément mal formé.
  - **Store :**
    - nom en double avec une autre casse ;
    - 26e automatisation ;
    - 4e condition et 4e action ;
    - `enabledFor` ne renvoie que les automatisations actives de ce déclencheur et de ce serveur.
- [ ] **Step 2: Lancer** → échec.
- [ ] **Step 3: Implémenter.** Faire `npm run db:generate` puis `npx biome format --write drizzle`.
- [ ] **Step 4: Lancer** → tout passe.
- [ ] **Step 5: Commit** `feat(automations): storage and rules`

### Task 3: Automatisations — commandes, moteur, événements, README

**Files:**
- Create: `src/modules/automations/{commands,engine,events,index}.ts`
- Modify:
  - `src/modules/automations/rules.ts` (ajout de `createRunGate` et de son test) ;
  - `src/core/permissions.ts`, `src/modules/index.ts`, `tests/modules/index.test.ts` ;
  - `README.md`.

**Interfaces:**
- Consumes : tout ce qui précède, plus `checkRoleForSetup` (`src/core/role-setup.ts`), `assignableRoleIds` (`src/core/role-safety.ts`), `createCase` (`src/db/mod-cases.ts`), `parseDuration` et `MAX_TIMEOUT_SECONDS` (`src/core/duration.ts`) et `createCooldown`.
- **`rules.ts` :**
  - `createRunGate(): { tryRun(automationId: number, userId: string, now: number): boolean }`, qui accepte au plus une exécution par paire automatisation et membre toutes les `RUN_GATE_MS` ;
  - c'est `createCooldown(RUN_GATE_MS)` avec la clé `${id}:${userId}`.
- `/automation` (le nom est une option texte de 1 à 50 caractères, comparée sans tenir compte de la casse) :
  - **`create`** : `name: trigger:(choices TRIGGERS) [role:]`.
    - `role` est obligatoire pour `role-added`/`role-removed` (`UserError('This trigger needs a role.')`) et ignoré sinon.
    - Réponse : `` Automation **${name}** created (disabled). Add conditions and actions, then use `/automation enable`. ``
  - **`condition`** : `name: type:(channel|has-role|lacks-role|contains|emoji) [channel:] [role:] [text:(1–100)] [emoji:]`.
    - Le type doit être permis pour le déclencheur, sinon `UserError("This condition doesn't fit this automation's trigger.")`.
    - L'option dont le type a besoin est obligatoire : `UserError('This condition needs the <option> option.')`.
    - Réponse : `Condition added.`
  - **`action`** : `name: type:(send|dm|add-role|remove-role|react|delete|timeout) [channel:(texte)] [role:] [text:(1–2000)] [emoji:] [duration:]`.
    - Les règles de permis et d'option sont les mêmes que pour `condition` (`UserError("This action doesn't fit this automation's trigger.")`).
    - `add-role` et `remove-role` passent par `checkRoleForSetup`.
    - `timeout` passe par `parseDuration` et accepte de 60 à `MAX_TIMEOUT_SECONDS` (`UserError('The duration must be between 1 minute and 28 days.')`).
    - Pour `send`, le bot doit pouvoir écrire dans le salon (`UserError("I can't send messages in that channel.")`).
    - Réponse : `Action added.`
  - **`list`** : un embed, avec une ligne par automatisation : `` **name** · trigger · ✅/⏸️ · N conditions · N actions ``. S'il n'y en a aucune : `No automations yet.`
  - **`enable`**, **`disable`** et **`delete`** répondent `Automation **name** enabled.`, `disabled.` et `deleted.`
- **`engine.ts` :** `runAutomations(ctx, trigger, input: { guild; member: GuildMember; facts: Facts; message?: Message; triggerRoleId?: string }): Promise<void>`.
  1. Lit `enabledFor(trigger)`.
  2. Pour `role-*`, ne garde que les automatisations dont `triggerRoleId` correspond à `input.triggerRoleId`.
  3. Vérifie `conditionsMet`, puis `runGate.tryRun`.
  4. Exécute les actions dans l'ordre :
     - `send` dans le salon, `dm` au membre, avec `fillVariables` et des mentions limitées au membre ;
     - les rôles, vérifiés avec `assignableRoleIds`, puis `member.roles.add/remove(…, 'Automation: name')` ;
     - `react` et `delete` sur `input.message` ;
     - `timeout` si `member.moderatable`, puis `createCase`.
  5. Chaque action est dans son propre `try` avec un `warn`.
  6. La fonction ne lance jamais d'exception.
- **`events.ts`** : on ignore toujours les membres bots.
  - **`messageCreate`** : en serveur, pas un bot ni un webhook. Facts : salon, rôles de l'auteur, contenu.
  - **`messageReactionAdd`** : on charge les partiels (réaction, utilisateur) et on récupère le membre. Facts : salon, rôles, emoji (`reactionKey`). Le `message` est le message de la réaction.
  - **`guildMemberUpdate`** :
    - si l'ancien membre est partiel, on ne fait rien, car les rôles d'avant sont inconnus ;
    - pour chaque rôle ajouté, on appelle `role-added` avec `triggerRoleId` ;
    - pour chaque rôle retiré, on appelle `role-removed`.
  - **`voiceStateUpdate`** : un changement de salon déclenche `voice-leave` pour l'ancien salon puis `voice-join` pour le nouveau. Facts : `channelId` = le salon vocal concerné.
  - **`guildMemberAdd`** → `member-join`.

  Chaque gestionnaire est entouré d'un `try` qui fait `warn`.
- **README** (français, **UTF-8**) :
  - une section « Réponses automatiques » ;
  - une section « Automatisations », avec la liste des déclencheurs, des conditions et des actions, les combinaisons refusées, le fait qu'une automatisation est créée désactivée, et un exemple complet en 4 commandes (rôle par réaction ✅ dans #règlement + MP).
  - Dans « Limites connues » :
    - délai de 10 s par salon (réponses automatiques) et de 5 s par automatisation et par membre, remis à zéro au redémarrage ;
    - pas d'éditeur par menus successifs (commandes à options ; l'éditeur visuel viendra avec le dashboard) ;
    - un rôle ou un salon supprimé fait échouer l'action en silence (log seulement) ;
    - les conditions et les actions ne se modifient pas : il faut supprimer l'automatisation et la recréer ;
    - une réaction sur un très vieux message déclenche quand même l'automatisation.

- [ ] **Step 1: Tests**
  - **`createRunGate` :** 2e exécution refusée avant 5 s, acceptée après ; une autre automatisation ou un autre membre est indépendant.
  - **Index :** 37 commandes, accès `automation`.
  - Lancer → échec.
- [ ] **Step 2: Implémenter** `commands.ts`, `engine.ts`, `events.ts` et `index.ts` ; ajouter `COMMAND_ACCESS.automation` et enregistrer le module.
- [ ] **Step 3: README.** Vérifier que `file README.md` indique UTF-8.
- [ ] **Step 4: `npm test && npm run build && npm run lint`** → tout passe.
- [ ] **Step 5: Commit** `feat(automations): commands, engine and README`
