# Mini-jeux — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** étape 16 de la §9 de la conception, la dernière de la phase 1. Une commande `/game` lance cinq jeux, tous joués avec des boutons :
- à deux, avec un défi à accepter : morpion, puissance 4, pierre-feuille-ciseaux ;
- seul : pendu (mots anglais) et devine le nombre.

Une partie est annulée après 2 minutes sans action.

**Architecture :**
- **Module `src/modules/games`** :
  - `rules.ts` : toute la logique pure des cinq jeux ;
  - `words.ts` : la liste de mots du pendu ;
  - `session.ts` : les parties en cours, **en mémoire seulement** (pas de table, pas de migration), avec le minuteur d'inactivité ;
  - `views.ts` : construit le message de chaque jeu (texte et boutons), en fonctions pures ;
  - `commands.ts` : `/game` ;
  - `components.ts` : le gestionnaire des boutons, des menus et de la fenêtre de saisie (préfixe `game`) ;
  - `index.ts`.
- **Identifiants :** chaque partie a un id aléatoire de 8 caractères hexadécimaux, et un bouton a le `customId` `game:<id>:<action>[:<arg>]`. Un id aléatoire évite qu'un vieux bouton d'avant un redémarrage tombe sur une nouvelle partie.

**Tech Stack:** Node ≥ 22, TypeScript strict ESM (imports relatifs en `.js`), discord.js 14.28, Vitest (`vi.useFakeTimers`), Biome. Aucune nouvelle dépendance, aucune migration.

**Spec:** `docs/superpowers/specs/2026-12-10-bot-discord-design.md` (§7.0, §7.19)

## Global Constraints

- **Langue :** tout est en anglais (commandes, réponses, mots du pendu, logs, commentaires, tests). Seul le README est en français, en UTF-8.
- **Commande :** `/game` avec cinq sous-commandes :
  - `tictactoe opponent:<user>`, `connect4 opponent:<user>`, `rps opponent:<user>` ;
  - `hangman`, `guess`.

  Elle a `setContexts(InteractionContextType.Guild)` et pas de `setDefaultMemberPermissions`.
- **Accès** (`COMMAND_ACCESS`) : `game` → `{ level: 'everyone' }`. Le projet passe à **39 commandes slash**.
- **Inactivité :** `INACTIVITY_MS = 120_000`. Le délai repart à zéro à chaque action valide. À expiration, le message de la partie devient `Game cancelled: no activity for 2 minutes.` et perd ses boutons. Un défi non accepté expire de la même façon.
- **Une seule partie par personne :** quelqu'un qui est déjà dans une partie ou un défi en cours ne peut pas en lancer ni en accepter une autre. Message : `You are already in a game.`, ou `<mention> is already in a game.` pour l'adversaire.
- **Défi :**
  - Le message est public : `<challenger> challenges <opponent> to <Game name>!`, avec les boutons `Accept` (vert) et `Decline` (rouge).
  - Seul l'adversaire peut répondre. Les autres reçoivent la réponse éphémère `Only <mention> can answer this challenge.`
  - Si l'adversaire refuse, le message devient `<opponent> declined the challenge.`, sans boutons.
  - On ne peut défier ni soi-même (`You can't challenge yourself.`) ni un bot (`You can't challenge a bot.`).
- **Mentions :** le message de défi a `allowedMentions: { users: [opponentId] }` pour notifier l'adversaire. Tous les autres messages ont `{ parse: [] }`.
- **Clics refusés :** ces réponses sont éphémères et ne changent rien à la partie.
  - Quelqu'un qui ne joue pas : `This game is not yours.`
  - Un joueur hors de son tour : `It's not your turn.`
  - Id inconnu ou partie finie : `This game is no longer available.`
- **Morpion :** grille 3×3 de boutons. Le lanceur du défi joue ❌ et commence, l'adversaire joue ⭕. Une case prise est désactivée. Fin de partie : victoire ou égalité.
- **Puissance 4 :**
  - Plateau de 6 lignes × 7 colonnes, affiché en texte avec ⚫ (vide), 🔴 (lanceur, commence) et 🟡 (adversaire).
  - Boutons `1` à `7`, en deux rangées (1–4, puis 5–7). Une colonne pleine est désactivée.
  - Il faut aligner 4 pions horizontalement, verticalement ou en diagonale. Plateau plein = égalité.
- **Pierre-feuille-ciseaux :** une seule manche, avec les boutons `Rock` 🪨, `Paper` 📄 et `Scissors` ✂️.
  - Chaque joueur choisit en secret. Il reçoit la réponse éphémère `You picked <Rock|Paper|Scissors>.` et ne peut pas changer son choix.
  - Le message public indique qui a déjà choisi.
  - Quand les deux ont choisi, il montre les deux choix et le gagnant, ou l'égalité.
- **Pendu :**
  - Un mot tiré de `WORDS`, affiché avec des tirets (`_ _ a _`). Le message montre aussi les lettres fausses et les vies restantes (`MAX_WRONG = 6`).
  - Les lettres se choisissent dans deux menus déroulants : `A–M` et `N–Z`. Les lettres déjà jouées en sont retirées, et un menu qui n'a plus de lettre disparaît.
  - Gagné : toutes les lettres trouvées. Perdu : 6 erreurs. Dans les deux cas, le mot est révélé.
- **Devine le nombre :**
  - Nombre secret entre 1 et `GUESS_MAX = 100`, en `GUESS_TRIES = 7` essais.
  - Un bouton `Guess` ouvre une fenêtre de saisie (modal) avec un champ texte.
  - Le message montre l'historique des essais (`50 → higher`, `75 → lower`…) et les essais restants. Gagné : le nombre est trouvé. Perdu : plus d'essais, et le nombre est révélé.
  - Une saisie invalide reçoit `UserError('Enter a whole number from 1 to 100.')` et ne compte pas comme un essai.
- **Fin de partie :** le message final retire tous les boutons et la partie est supprimée de la mémoire.
- **Événements et minuteurs :** ils ne lancent jamais d'exception. En cas d'échec (message supprimé, permission manquante), `ctx.logger.warn`, et la partie est quand même libérée.
- **Imports :** les modules n'importent que `src/core` et `src/db`. `.npmrc` garde `ignore-scripts=true`.

## Review Focus

1. **Deux clics presque simultanés sur la même case ou la même colonne :** le second est refusé (case prise, colonne pleine ou tour passé) sans corrompre le plateau. Couvert par Task 1 (`tttPlay` et `c4Drop` refusent un coup illégal) et Task 3 (le gestionnaire revérifie le tour).
2. **Bouton cliqué après un redémarrage ou après la fin :** réponse `This game is no longer available.` Les ids sont aléatoires, donc aucune collision. Couvert par Task 2.
3. **Message supprimé avant l'expiration :** l'erreur est journalisée et les joueurs sont libérés. Couvert par Task 2 (un `onExpire` qui rejette libère quand même).
4. **Saisie du nombre invalide** (`abc`, `0`, `101`, `4.5`, vide) : refus sans perdre d'essai ; ` 42 ` est accepté. Couvert par Task 1 (`parseGuess`).
5. **Spectateur ou joueur hors tour qui clique :** refus éphémère, rien ne change. Couvert par Task 1 (`actorProblem`).

---

## File Structure

```
src/modules/games/rules.ts         logique pure des 5 jeux
src/modules/games/words.ts         WORDS (pendu)
src/modules/games/session.ts       parties en mémoire + inactivité
src/modules/games/views.ts         messages (texte + composants)
src/modules/games/commands.ts      /game
src/modules/games/components.ts    gestionnaire préfixe `game`
src/modules/games/index.ts         gamesModule
src/core/permissions.ts            + game
src/modules/index.ts               + gamesModule
README.md                          section « Mini-jeux » + limites
tests/modules/games/{rules,session,views}.test.ts
tests/modules/index.test.ts        39 commandes
```

---

### Task 1: Logique pure des jeux

**Files:**
- Create: `src/modules/games/rules.ts`, `src/modules/games/words.ts`, `tests/modules/games/rules.test.ts`

**Interfaces:**
- Produces (`rules.ts`) :
  - `INACTIVITY_MS = 120_000`.
  - **Morpion :**
    - `type Mark = 'X' | 'O' | null` ;
    - `tttPlay(board: Mark[], cell: number, mark: 'X' | 'O'): boolean` : pose la marque (mutation) et renvoie `true` ; renvoie `false` si la case est hors de 0–8 ou déjà prise ;
    - `tttResult(board: Mark[]): 'X' | 'O' | 'draw' | null`.
  - **Puissance 4 :**
    - `C4_ROWS = 6`, `C4_COLS = 7` ;
    - `type Disc = 0 | 1 | 2` ;
    - `c4Empty(): Disc[][]` : 6 lignes, la ligne 0 en haut ;
    - `c4Drop(board: Disc[][], col: number, disc: 1 | 2): boolean` : `false` si la colonne est hors limites ou pleine ;
    - `c4Result(board: Disc[][]): 1 | 2 | 'draw' | null`.
  - **Pierre-feuille-ciseaux :**
    - `type Rps = 'rock' | 'paper' | 'scissors'` ;
    - `rpsResult(a: Rps, b: Rps): 'a' | 'b' | 'draw'`.
  - **Pendu :**
    - `MAX_WRONG = 6` ;
    - `maskWord(word: string, guessed: ReadonlySet<string>): string` : lettres séparées par des espaces, `_` pour une lettre non trouvée ;
    - `wrongLetters(word, guessed): string[]` : dans l'ordre alphabétique ;
    - `hangmanResult(word, guessed): 'won' | 'lost' | null`.
  - **Devine le nombre :**
    - `GUESS_MAX = 100`, `GUESS_TRIES = 7` ;
    - `parseGuess(raw: string): number | null` : entier de 1 à 100 après `trim`, sinon `null` ;
    - `compareGuess(target: number, n: number): 'higher' | 'lower' | 'correct'` : `'higher'` signifie que le nombre secret est plus grand.
  - **Contrôles :**
    - `challengeProblem(challengerId: string, opponent: { id: string; bot: boolean }): string | null` : renvoie le message du défi refusé (soi-même ou bot), ou `null` si le défi est valide ;
    - `actorProblem(players: readonly string[], userId: string, turnPlayer: string | null): string | null` : `This game is not yours.` / `It's not your turn.` / `null`. `turnPlayer` vaut `null` quand le jeu n'a pas de tour (PFC, ou défi en attente).
- Produces (`words.ts`) : `WORDS: readonly string[]`. Au moins 100 mots anglais courants, de 4 à 10 lettres, uniquement `a–z` en minuscules, sans doublon ni mot offensant.

- [ ] **Step 1: Tests**
  - **Morpion :**
    - Les 8 lignes gagnantes (3 lignes, 3 colonnes, 2 diagonales) donnent le gagnant.
    - Une grille pleine sans ligne donne `'draw'`, une grille vide donne `null`.
    - Jouer une case prise, ou les cases `-1` et `9`, renvoie `false` sans changer la grille.
  - **Puissance 4 :**
    - Les pions tombent en bas.
    - Une 7ᵉ pièce dans une colonne renvoie `false`, comme les colonnes `-1` et `7`.
    - Victoire horizontale, verticale et dans les deux diagonales.
    - Trois pions alignés ne gagnent pas.
    - Un plateau plein sans gagnant donne `'draw'`.
  - **PFC :** les 9 combinaisons.
  - **Pendu :**
    - `maskWord('apple', new Set(['p']))` = `'_ p p _ _'`.
    - `wrongLetters` est trié.
    - `'won'` quand toutes les lettres sont trouvées, `'lost'` à 6 lettres fausses.
  - **Nombre :**
    - `parseGuess` : `' 42 '` → 42 ; `'1'` → 1 ; `'100'` → 100.
    - `parseGuess` donne `null` pour `'0'`, `'101'`, `'4.5'`, `'abc'`, `''` et `'1e2'`.
    - `compareGuess` donne les trois cas.
  - **Contrôles :**
    - `challengeProblem` : soi-même → `You can't challenge yourself.`, bot → `You can't challenge a bot.`, sinon `null`.
    - `actorProblem` : spectateur → `This game is not yours.`, joueur hors tour → `It's not your turn.`, joueur à son tour ou `turnPlayer` à `null` → `null`.
  - **`WORDS` :** au moins 100 mots, tous dans `/^[a-z]{4,10}$/`, aucun doublon.
- [ ] **Step 2: `npx vitest run tests/modules/games/rules.test.ts`** → échec (module absent).
- [ ] **Step 3: Implémenter** `rules.ts` et `words.ts`. `c4Result` parcourt tout le plateau, dans 4 directions.
- [ ] **Step 4: `npm test && npm run build && npm run lint`** → tout passe.
- [ ] **Step 5: Commit** `feat(games): game rules`

### Task 2: Parties en mémoire

**Files:**
- Create: `src/modules/games/session.ts`, `tests/modules/games/session.test.ts`

**Interfaces:**
- Consumes : `INACTIVITY_MS` (Task 1).
- Produces :
  - `type Session<S = unknown> = { id: string; kind: GameKind; players: string[]; state: S; channelId: string; messageId: string | null }`.
  - `type GameKind = 'tictactoe' | 'connect4' | 'rps' | 'hangman' | 'guess'`.
  - `createSession<S>(input: { kind: GameKind; players: string[]; state: S; channelId: string }, onExpire: (s: Session<S>) => Promise<void>): Session<S> | { busy: string }` :
    - si un joueur est déjà dans une partie, ne crée rien et renvoie `{ busy: userId }` ;
    - sinon crée la partie avec un id `randomBytes(4).toString('hex')` et lance le minuteur (`unref`).
  - `getSession(id: string): Session | undefined`.
  - `touch(id: string): void` : relance le minuteur de `INACTIVITY_MS`.
  - `endSession(id: string): void` : arrête le minuteur et libère les joueurs. Sans effet si l'id est inconnu.
  - `isBusy(userId: string): boolean`.
  - À l'expiration, la partie est d'abord supprimée et les joueurs libérés. Ensuite `onExpire(s)` est appelé, et un rejet est avalé (le `warn` est fait par l'appelant dans `onExpire`).
  - `resetSessions(): void` : réservé aux tests, vide tout et arrête les minuteurs.

- [ ] **Step 1: Tests** (`vi.useFakeTimers`, `resetSessions` dans `afterEach`)
  - Une partie créée est trouvée par `getSession`, et ses joueurs sont `isBusy`.
  - Un second `createSession` avec un joueur déjà occupé renvoie `{ busy: <son id> }`.
  - Les ids font 8 caractères hexadécimaux et 50 créations donnent 50 ids différents.
  - Expiration :
    - Après 119 999 ms, la partie existe encore.
    - À 120 000 ms, `onExpire` est appelé une fois, la partie a disparu et les joueurs sont libres.
  - `touch` à 100 s repousse l'expiration à 220 s.
  - `endSession` libère les joueurs, et `onExpire` n'est jamais appelé.
  - Un `onExpire` qui rejette libère quand même les joueurs, sans rejet non géré.
- [ ] **Step 2: Lancer** → échec.
- [ ] **Step 3: Implémenter** avec une `Map<string, Session & { timer }>` et un `Set` des joueurs occupés, au niveau du module.
- [ ] **Step 4: `npm test && npm run build && npm run lint`** → tout passe.
- [ ] **Step 5: Commit** `feat(games): in-memory sessions`

### Task 3: Jeux à deux et commande `/game`

**Files:**
- Create: `src/modules/games/views.ts`, `src/modules/games/commands.ts`, `src/modules/games/components.ts`, `src/modules/games/index.ts`, `tests/modules/games/views.test.ts`
- Modify: `src/core/permissions.ts` (+ `game`), `src/modules/index.ts` (+ `gamesModule`), `tests/modules/index.test.ts` (39)

**Interfaces:**
- Consumes : Tasks 1 et 2.
- Produces :
  - **État des parties à deux (`views.ts`) :**
    - `type DuelState = { pending: boolean; turn: 0 | 1; board: Mark[] | Disc[][] | null; picks: [Rps | null, Rps | null] }` ;
    - `players[0]` est le lanceur et `players[1]` l'adversaire.
  - **Vues (`views.ts`)**, qui renvoient toutes `{ content: string; components: ActionRowBuilder<…>[]; allowedMentions }` :
    - `challengeView(s: Session<DuelState>)` ;
    - `tttView(s, outcome?: string)`, `c4View(s, outcome?)`, `rpsView(s, outcome?)` ;
    - quand `outcome` est donné, la partie est finie : le texte se termine par la ligne `outcome` et `components` est vide.
  - **Boutons (`customId`) :**
    - `game:<id>:accept`, `game:<id>:decline` ;
    - `game:<id>:ttt:<0-8>` ;
    - `game:<id>:c4:<0-6>` ;
    - `game:<id>:rps:<rock|paper|scissors>`.
  - `gameCommand: SlashCommand` (`/game` et ses 5 sous-commandes ; `hangman` et `guess` sont déclarées ici mais répondent `UserError('Coming soon.')` jusqu'à la Task 4).
  - `gameComponents: ComponentHandler` (préfixe `game`).
  - `gamesModule: Module`.
- **Lancement d'un défi :**
  1. `challengeProblem`.
  2. `createSession`, puis `{ busy }` → `UserError` (voir Global Constraints).
  3. `i.reply(challengeView)`, en récupérant le message avec `withResponse: true` (ou `fetchReply`) pour remplir `messageId`.
- **`onExpire` :** récupère le salon dans le cache du client, puis édite le message avec le texte d'inactivité et `components: []`. En cas d'échec, `ctx.logger.warn`.
- **Gestionnaire de clic :**
  1. Session inconnue → réponse éphémère `This game is no longer available.`
  2. `actorProblem`, puis le coup est revérifié avec `tttPlay`/`c4Drop` ; un refus donne une réponse éphémère.
  3. Coup valide : `touch`, puis `i.update(vue)`.
  4. Fin de partie : `endSession` et vue avec `outcome` (`<mention> wins!` ou `It's a draw!`).
- **Accepter un défi :** accepter vaut action, donc `touch`. Le défi passe à `pending: false` et la vue du jeu s'affiche (`turn: 0`, puis `turn` alterne).
- **PFC :** les clics se font avec `actorProblem(players, user, null)`. Un deuxième choix du même joueur donne la réponse éphémère `You already picked.`

- [ ] **Step 1: Tests (`views.test.ts`)** sur des sessions construites à la main
  - **`challengeView` :**
    - 2 boutons, `accept` puis `decline` ;
    - `allowedMentions.users` ne contient que l'adversaire.
  - **`tttView` :**
    - 3 rangées de 3 boutons ;
    - une case prise montre ❌ ou ⭕ et est désactivée ;
    - le texte nomme le joueur dont c'est le tour.
  - **`c4View` :**
    - 6 lignes de 7 emoji dans le texte ;
    - boutons en rangées de 4 puis 3 ;
    - une colonne pleine a son bouton désactivé.
  - **`rpsView` :** sans `outcome`, le texte indique qui a choisi mais jamais quoi.
  - **Avec `outcome` :** `components` est vide et le texte finit par `outcome`.
  - **`customId` :** chacun commence par `game:<id>:` et fait au plus 100 caractères.
  - **Index :** le test d'index passe à 39 commandes.
- [ ] **Step 2: Lancer** → échec.
- [ ] **Step 3: Implémenter** `views.ts`, `commands.ts`, `components.ts` et `index.ts`, puis ajouter `game: { level: 'everyone' }` et brancher le module.
- [ ] **Step 4: `npm test && npm run build && npm run lint`** → tout passe.
- [ ] **Step 5: Commit** `feat(games): two-player games`

### Task 4: Jeux solo et README

**Files:**
- Modify: `src/modules/games/views.ts`, `src/modules/games/commands.ts`, `src/modules/games/components.ts`, `tests/modules/games/views.test.ts`, `README.md`

**Interfaces:**
- Consumes : Tasks 1 à 3.
- Produces :
  - **Pendu :**
    - `type HangmanState = { word: string; guessed: Set<string> }` ;
    - `hangmanView(s: Session<HangmanState>, outcome?: string)` ;
    - menus `game:<id>:letters:am` et `game:<id>:letters:nz` (`StringSelectMenu`, 1 choix, une option par lettre restante en `a`…`z`, libellé en majuscule).
  - **Devine le nombre :**
    - `type GuessState = { target: number; tries: { n: number; hint: 'higher' | 'lower' }[] }` ;
    - `guessView(s: Session<GuessState>, outcome?: string)` ;
    - bouton `game:<id>:guess` ;
    - fenêtre de saisie `game:<id>:guessmodal` avec le champ `value` (court, requis, 3 caractères max), envoyée avec `i.showModal`. L'envoi revient au gestionnaire par le même préfixe et répond par `i.update` (le modal vient d'un message).
  - **Joueur solo :** `players = [auteur]`, `actorProblem(players, user, auteur)`.
  - **Lancement :**
    - `hangman` tire un mot de `WORDS` avec `randomInt`, `guess` tire un nombre de 1 à 100 ;
    - on remplace le `Coming soon.` de la Task 3.
  - **Fins de partie :**
    - pendu : `You won! The word was **<word>**.` / `You lost! The word was **<word>**.` ;
    - nombre : `You found it in <k> tries!` (`try` au singulier) / `Out of tries! The number was **<n>**.`
- [ ] **Step 1: Tests (`views.test.ts`)**
  - **`hangmanView` :**
    - Avec `guessed = {a, n}`, le menu A–M n'a pas `a` (12 options) et le menu N–Z n'a pas `n` (12 options).
    - Avec toutes les lettres de A à M jouées, il n'y a qu'une rangée de composants.
    - Le texte montre `maskWord`, les lettres fausses et le nombre de vies.
  - **`guessView` :**
    - Il montre l'historique (`50 → higher`) et les essais restants (`7 - tries.length`).
    - Il a 1 bouton `game:<id>:guess`.
  - **Avec `outcome` :** `components` est vide.
- [ ] **Step 2: Lancer** → échec.
- [ ] **Step 3: Implémenter.**
  - Une lettre déjà jouée (deux clics rapides) donne la réponse éphémère `You already tried that letter.`
  - Une saisie invalide donne `UserError('Enter a whole number from 1 to 100.')`.
  - Ajouter au README une section « Mini-jeux » après « Statistiques » : les commandes, qui peut jouer, la règle des 2 min et la règle d'une partie par personne. Ajouter dans « Limites connues » : parties perdues au redémarrage, une partie à la fois même sur deux serveurs.
- [ ] **Step 4: `npm test && npm run build && npm run lint && file README.md`** → tout passe ; README en UTF-8.
- [ ] **Step 5: Commit** `feat(games): hangman and guess the number`
