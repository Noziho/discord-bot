# Bot Discord multi-fonctions — Conception (phase 1 : le bot complet)

Date : 2026-12-10
Statut : validé par le propriétaire le 2026-12-10

## 1. Intention

Un bot Discord « tout-en-un » comparable à Nova (novax.gg) — modération, bienvenue,
niveaux, tickets, giveaways, protection, etc. — mais **entièrement gratuit** : aucune
fonction payante, aucune limite artificielle. Le propriétaire l'héberge lui-même.

**La phase 1 est le bot complet** (tous les modules ci-dessous, décision du
propriétaire). Le dashboard web est la phase 2. Le bot est construit module par
module, une pull request par module, dans l'ordre de la section 9 ; il est
utilisable dès que le socle et la modération sont fusionnés.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs (phase 1)**
- Un socle solide sur lequel tous les modules se branchent de la même façon.
- Configuration par serveur via commandes slash.
- Tous les modules de la section 7, utilisables au quotidien.

**Non-objectifs (phase 1)**
- **Musique : exclue du projet** (décision du propriétaire).
- Dashboard web (phase 2).
- Sharding (inutile sous ~2 500 serveurs).
- Traduction multilingue : textes du bot en anglais uniquement (décision du propriétaire).

**Anti-objectifs (échec même si « ça marche »)**
- Toute fonction bloquée derrière un paiement ou une limite.
- Une erreur dans une commande qui fait planter tout le bot.
- Un modérateur qui peut sanctionner quelqu'un au-dessus de lui dans la hiérarchie.
- Reprendre le nom, le logo ou l'apparence de Nova : le bot a sa propre identité
  (nom à choisir par le propriétaire, configuré dans le portail développeur Discord).

## 3. Approches envisagées

| Approche | Compromis | Décision |
|---|---|---|
| **TypeScript + discord.js v14** | Écosystème le plus large (images, BDD), même langage que le futur dashboard ; ~100-200 Mo RAM | **Retenue par le propriétaire** |
| Rust (serenity/poise) | Très léger (~30 Mo), mais 2-3× plus long à développer, moins de librairies | Écartée |
| Python (discord.py) | Simple, mais plus lent et pas de code partagé avec un dashboard web | Écartée |

Configuration : par commandes slash maintenant, dashboard web plus tard (choix du
propriétaire).

## 4. Choix techniques

| Sujet | Choix | Raison |
|---|---|---|
| Runtime | Node.js ≥ 22 LTS, TypeScript en mode `strict`, ESM | Standard actuel |
| Librairie Discord | discord.js v14 | Choix du propriétaire (via TypeScript) |
| Base de données | SQLite (fichier) via **better-sqlite3** + **Drizzle ORM** (migrations) | Gratuit, zéro serveur ; Drizzle permet de passer à PostgreSQL pour le dashboard |
| Validation config / env | zod | Erreurs claires au démarrage |
| Logs applicatifs | pino | Léger, structuré |
| Tests | Vitest | Rapide, natif TS |
| Lint / format | Biome | Un seul outil |
| Gestionnaire de paquets | npm | Déjà installé |
| Dev | `tsx watch` ; build `tsc` vers `dist/` | |
| Images (bienvenue, carte de rang, graphiques) | @napi-rs/canvas | Sans dépendance système, marche sous Windows/Linux/ARM |
| Tâches planifiées (giveaways, sauvegardes, compteurs, rappels) | Planificateur maison : échéances stockées en BDD, vérifiées toutes les 15 s | Survit aux redémarrages du bot |

Secrets dans `.env` (jamais commité) : `DISCORD_TOKEN`, `CLIENT_ID`, `DEV_GUILD_ID`
(optionnel), `DATABASE_PATH` (défaut `./data/bot.db`). Un `.env.example` est commité.

## 5. Architecture

```
src/
  index.ts              démarrage : env, BDD, client, chargement des modules
  core/
    client.ts           création du client discord.js (intents)
    module.ts           type Module { name, commands[], events[] }
    registry.ts         charge tous les modules, route interactions/événements
    errors.ts           gestion d'erreurs centralisée
    permissions.ts      vérifs de hiérarchie (modérateur / cible / bot)
    embeds.ts           embeds standardisés (succès, erreur, info)
  db/
    schema.ts           tables Drizzle
    index.ts            connexion + migrations au démarrage
    scheduler.ts        tâches planifiées persistées
    canvas/             helpers de génération d'images
  modules/
    config/             /config …
    moderation/         /ban /kick /timeout /warn /warnings /unwarn /clear /unban
    logs/               écoute des événements → salon de logs
    report/             /report + menu contextuel « Signaler le message »
    utility/            /user /avatar /server /ping /botinfo
    embeds/             /embed (constructeur)
    welcome/            bienvenue, départ, rôle auto, boosts
    roles/              panneaux de rôles (boutons, menus, réactions), /color
    levels/             XP, /rank, /top, récompenses
    tickets/            panneaux, tickets, transcriptions
    applications/       candidatures staff
    giveaways/          concours
    automod/            filtres automatiques
    protection/         anti-raid, anti-nuke, blocage des bots
    backups/            sauvegardes de serveur
    voice/              vocaux temporaires, salons compteurs
    autoresponder/      réponses automatiques
    automations/        déclencheur → conditions → actions
    stats/              statistiques + graphiques
    games/              mini-jeux
scripts/
  deploy-commands.ts    enregistre les commandes (serveur de dev ou global)
tests/
```

**Contrat de module** : chaque module exporte un objet `Module` avec ses commandes
(définition + handler) et ses écouteurs d'événements. Ajouter un module = créer un
dossier et l'ajouter à la liste du registre. Aucun module n'importe un autre module ;
ils partagent seulement `core/` et `db/`.

**Robustesse** : chaque handler est exécuté dans un `try/catch` du registre ; en cas
d'erreur, l'utilisateur reçoit un message éphémère « Something went wrong. » et
l'erreur est loguée. `unhandledRejection` / `uncaughtException` sont logués sans
arrêter le processus (sauf erreur fatale au démarrage).

**Intents** : Guilds, GuildMembers*, GuildMessages, MessageContent*, GuildModeration,
GuildVoiceStates, GuildMessageReactions, GuildExpressions. (*) intents privilégiés à
activer dans le portail développeur — nécessaires pour les logs, l'XP, l'AutoMod et
les arrivées/départs.

**Permission du bot** : Administrateur recommandé (protection et sauvegardes en ont
besoin) ; le lien d'invitation du README le demande.

**Multi-serveurs** : toute donnée est rattachée à un `guild_id`. Le bot peut être
utilisé sur plusieurs serveurs sans changement.

## 6. Données

Chaque module possède ses propres tables (préfixées par le nom du module), toutes
avec `guild_id`. Le schéma exact des modules autres que la modération est laissé au
développeur. Tables du socle et de la modération :

- `guild_config` : `guild_id` (PK), `log_channel_id`, `mod_log_channel_id`,
  `report_channel_id`, `mod_role_ids` (JSON), `admin_role_ids` (JSON),
  `dm_on_sanction` (bool, défaut vrai),
  `updated_at`. Une ligne créée à la volée au premier besoin.
- `mod_case` : `id`, `guild_id`, `case_number` (incrémental **par serveur**), `type`
  (ban/unban/kick/timeout/untimeout/warn/unwarn/clear), `target_id`, `moderator_id`,
  `reason`, `duration_seconds` (nullable), `created_at`, `active` (pour les warns
  retirés).

## 7. Fonctions de la phase 1

Toutes les sections 7.x sont validées par le propriétaire (7.4 et suivantes ont été
proposées par Claude et acceptées telles quelles). Toute commande de configuration d'un module est réservée au niveau
admin (rôle admin du bot ou permission « Gérer le serveur »), sauf mention contraire.

### 7.0 Langue des commandes (décision du propriétaire)

**Tout ce que le bot affiche sur Discord est en anglais** : noms de commandes,
sous-commandes, options, réponses, embeds, formulaires, MP, messages de bienvenue par
défaut, images générées, logs du salon, mots du pendu. Les textes cités en français
ailleurs dans ce document sont à traduire en anglais. Le code entier (logs console, commentaires, tests) est aussi en anglais ; seul le README reste en français. Dans la suite du document, les
noms de commandes écrits en français sont remplacés par ceux de ce tableau, qui fait
foi :

| Module | Commandes |
|---|---|
| Config | `/config logs` `modlogs` `reports` `modroles add/remove` `adminroles add/remove` `dm enable/disable` `view` |
| Modération | `/ban` `/unban` `/kick` `/timeout` `/untimeout` `/warn` `/warnings` `/unwarn` `/clear` — options `member`, `reason`, `duration`, `amount`, `case`, `delete_days` |
| Signalement | `/report` ; menu contextuel « Report message » |
| Utilitaires | `/user` `/avatar` `/server` `/ping` `/botinfo` |
| Embeds | `/embed create` `edit` `button add` |
| Bienvenue | `/welcome channel` `message` `image enable/disable` `background` `autorole add/remove` `dm` `test` ; `/goodbye …` ; `/boost` |
| Rôles | `/roles panel create` `panel add` `reaction add` ; `/color` ; `/color palette add/remove` |
| Niveaux | `/levels reward add/remove` `exclude` `multiplier` `announce` ; `/rank` ; `/top` ; `/xp give/remove/reset` |
| Tickets | `/tickets panel create` `category add` ; `/ticket add/remove/rename/close` |
| Candidatures | `/application create` `question add` `panel` `list` `delete` |
| Giveaways | `/giveaway start/end/reroll/list/cancel` — options `prize`, `duration`, `winners`, `required_role`, `required_level` |
| AutoMod | `/automod enable/disable/action/exempt/words/links` |
| Protection | `/protection antiraid` `antinuke` `botblock` `trust add/remove` |
| Sauvegardes | `/backup create/list/info/load/delete/schedule` |
| Vocal | `/voice hub create` `rename` `limit` `lock` `unlock` `invite` `kick` `transfer` ; `/counter create/delete` |
| Réponses auto | `/autoresponse add/list/remove` |
| Automatisations | `/automation create/list/enable/disable/delete` |
| Stats | `/stats server` `member` |
| Jeux | `/tictactoe` `/connect4` `/rps` `/hangman` `/guess` |

### 7.1–7.3 Config, modération, logs, signalement

**Config** (`/config`, réservé à la permission « Gérer le serveur »)
- `/config logs salon:` — salon des logs serveur.
- `/config modlogs salon:` — salon des sanctions.
- `/config reports salon:` — salon de réception des signalements.
- `/config modroles ajouter|retirer role:` — rôles de niveau **modérateur**.
- `/config adminroles ajouter|retirer role:` — rôles de niveau **admin**.
- `/config dm activer|desactiver` — prévenir la personne sanctionnée en MP.
- `/config voir` — affiche la configuration actuelle.

**Modération — deux niveaux** (décision du propriétaire)

| Commande | Rôle modérateur | Rôle admin | Ou permission Discord native |
|---|---|---|---|
| `/warn membre raison`, `/warnings membre`, `/unwarn numero_de_cas` | oui | oui | Exclure temporairement des membres |
| `/timeout membre duree(ex. 10m, 2h, 1j ; max 28 j) raison?`, `/untimeout membre` | oui | oui | Exclure temporairement des membres |
| `/clear nombre(1-100) membre?` (messages < 14 jours, limite Discord) | oui | oui | Gérer les messages |
| `/kick membre raison?` | non | oui | Expulser des membres |
| `/ban membre raison? supprimer_messages?(0-7 j)`, `/unban id raison?` | non | oui | Bannir des membres |

- Le niveau admin inclut tout le niveau modérateur. La permission Discord
  « Administrateur » donne tout.
- Conséquence technique : les commandes de modération sont **visibles par tous** (pas
  de `default_member_permissions`, sinon les membres ayant seulement un rôle du bot ne
  les verraient pas) et **toutes les vérifications se font dans le code**
  (`core/permissions.ts`, table commande → niveau requis / permission native).
  Commandes désactivées en MP.
- Le bot doit lui-même avoir la permission Discord nécessaire ; sinon message
  d'erreur clair.
- Règles communes : impossible de se sanctionner soi-même, de sanctionner le
  propriétaire, quelqu'un d'un rôle ≥ au sien, ou au-dessus du rôle du bot.
- Chaque sanction crée un `mod_case`, envoie un embed dans le salon des sanctions
  (si configuré) et un MP à la cible si `dm_on_sanction` (échec silencieux ; le MP part
  **avant** le ban/kick).

**Logs** (dans `log_channel_id` si configuré, sinon rien)
- Message supprimé / modifié (auteur, salon, contenu avant/après).
- Arrivée / départ de membre (âge du compte à l'arrivée).
- Ban / unban (y compris ceux faits hors du bot).
- Rôle créé / supprimé / modifié ; salon créé / supprimé / modifié.
- Rôles d'un membre ajoutés / retirés ; changement de pseudo.
- Les messages des bots sont ignorés.

**Signalement**
- `/report membre raison` et menu contextuel « Signaler le message » sur un message.
- Envoie un embed dans `report_channel_id` avec lien vers le message ; réponse
  éphémère de confirmation à l'auteur. Si aucun salon configuré : message éphémère
  indiquant que les signalements ne sont pas activés.

### 7.4 Utilitaires
- `/user membre?`, `/avatar membre?`, `/server`, `/ping`, `/botinfo` — ouverts à tous.

### 7.5 Constructeur d'embeds et messages à boutons
- `/embed creer salon:` ouvre un formulaire (titre, description, couleur, image,
  pied de page) et publie l'embed. `/embed modifier lien_message:` le réédite.
- `/embed bouton ajouter lien_message: libelle: reponse:` — bouton qui répond un texte
  (éphémère) au clic ; jusqu'à 5 boutons par message.

### 7.6 Bienvenue, départ, boosts
- `/welcome salon:`, `/welcome message:` avec variables `{user}`, `{username}`,
  `{server}`, `{count}` ; `/welcome image activer|desactiver`, `/welcome fond url:`.
- Image générée : fond (image ou couleur), avatar rond, « Bienvenue {username} »,
  « Membre n°{count} ».
- `/welcome autorole ajouter|retirer role:` — rôles donnés à l'arrivée.
- `/welcome mp message:` — MP de bienvenue optionnel.
- Même chose pour le départ (`/goodbye …`, sans rôle ni MP).
- `/boost salon: message:` — remerciement à chaque boost.
- `/welcome test` — simule une arrivée pour voir le rendu.

### 7.7 Rôles : panneaux et couleurs
- `/roles panneau creer salon: type:(boutons|menu) mode:(normal|unique|ajout-seul)`,
  puis `/roles panneau ajouter lien_message: role: emoji? libelle?`.
  Normal = clic ajoute/retire ; unique = un seul rôle du panneau à la fois ;
  ajout-seul = on ne peut pas le retirer soi-même.
- Rôles par réaction classiques : `/roles reaction ajouter lien_message: emoji: role:`.
- `/color` (ouvert à tous) : menu avec la palette de couleurs définie par les admins
  (`/color palette ajouter nom: hex:`) ; le bot crée un rôle par couleur, placé juste
  sous son propre rôle, et un membre n'a qu'une couleur à la fois.
- Le bot refuse de gérer un rôle au-dessus du sien ou ayant des permissions
  dangereuses (Administrateur, Bannir, Gérer le serveur, Gérer les rôles).

### 7.8 Niveaux et XP
- XP texte : 15 à 25 aléatoire par message, au plus une fois par minute par membre.
- XP vocal : 10 par minute en vocal, sauf seul dans le salon, sourd ou en AFK.
- Niveau : XP nécessaire pour passer du niveau n à n+1 = 5n² + 50n + 100.
- Annonce de passage de niveau : même salon, salon dédié ou désactivée ; message
  personnalisable (`{user}`, `{level}`).
- `/levels recompense ajouter niveau: role:` ; mode cumul (garde tous les rôles) ou
  remplacement (seulement le plus haut) au choix.
- `/levels exclure salon|role:` — pas d'XP dans ces salons / pour ces rôles.
- `/levels multiplicateur role: valeur:` (ex. boosters ×1,5).
- `/rank membre?` → carte image (avatar, niveau, barre de progression, rang).
- `/top` → classement paginé (10 par page).
- Admin : `/xp donner|retirer membre: quantite:`, `/xp reset membre?`.

### 7.9 Tickets
- `/tickets panneau creer salon:` → embed + bouton « Ouvrir un ticket ». Option :
  plusieurs catégories (menu déroulant), chacune avec sa catégorie Discord, ses rôles
  staff et son message d'accueil.
- À l'ouverture : salon privé `ticket-0042` visible par l'auteur et le staff ; 1 ticket
  ouvert max par personne et par catégorie.
- Boutons : « Prendre en charge » (staff), « Fermer » (confirmation).
- Commandes dans un ticket : `/ticket ajouter|retirer membre:`, `/ticket renommer`.
- À la fermeture : transcription HTML envoyée dans le salon de transcriptions et en
  MP à l'auteur, puis suppression du salon après 10 s.

### 7.10 Candidatures staff
- `/candidature creer nom: salon_reponses: role_si_accepte?` puis jusqu'à 5 questions
  (limite des formulaires Discord).
- Panneau avec bouton « Postuler » → formulaire → réponse dans le salon staff avec
  boutons Accepter / Refuser (raison optionnelle). Le candidat est prévenu en MP et
  reçoit le rôle si accepté. Une candidature en attente max par personne.

### 7.11 Giveaways
- `/giveaway lancer prix: duree: gagnants: salon? role_requis? niveau_requis?`
  → embed avec bouton « Participer » (re-clic = se retirer), compteur de participants.
- Fin automatique (survit aux redémarrages), annonce des gagnants.
- `/giveaway terminer id`, `/giveaway reroll id`, `/giveaway liste`, `/giveaway annuler id`.
- Réservé au niveau modérateur.

### 7.12 AutoMod
- Filtres activables un par un : mots interdits (liste), invitations Discord, liens
  (avec liste de domaines autorisés), spam (plus de 5 messages en 5 s), mentions de
  masse (plus de 5 mentions), majuscules (plus de 70 % sur plus de 10 caractères),
  messages répétés.
- Action par filtre : supprimer, supprimer + avertir, supprimer + timeout (durée
  réglable). Chaque déclenchement est logué dans le salon des sanctions.
- Exemptions : rôles et salons ; le staff (niveau modérateur et plus) est exempté.

### 7.13 Protection (anti-raid, anti-nuke, bots)
- Anti-raid : plus de 10 arrivées en 10 s → mode raid pendant 10 min (les nouveaux
  arrivants sont exclus temporairement ou expulsés, au choix) + alerte au staff.
  Option : expulser les comptes de moins de N jours.
- Blocage des bots : un bot ajouté par quelqu'un hors de la liste de confiance est
  expulsé automatiquement.
- Anti-nuke : au-delà de 3 suppressions de salons, 3 suppressions de rôles ou 5 bans
  en 1 minute par une même personne (hors liste de confiance) → retrait de tous ses
  rôles + alerte au propriétaire (voir §11).
- `/protection confiance ajouter|retirer membre:` — réservé au propriétaire du serveur.

### 7.14 Sauvegardes
- `/backup creer`, `/backup liste`, `/backup infos id`, `/backup charger id`
  (confirmation obligatoire, action destructive), `/backup supprimer id`.
- Automatique toutes les 24 h (réglable), 30 sauvegardes conservées par serveur.
- Contenu : paramètres du serveur, rôles (permissions, couleurs, ordre), catégories
  et salons (permissions), emojis et stickers (fichiers stockés sur disque). Pas les
  messages ni les membres.
- Chargement réservé au propriétaire du serveur.

### 7.15 Vocal : salons temporaires et compteurs
- `/vocal hub creer categorie:` → salon « ➕ Créer un salon ». En le rejoignant, le
  membre obtient son propre salon (supprimé quand il est vide).
- Le créateur peut : `/vocal renommer`, `/vocal limite`, `/vocal verrouiller|deverrouiller`,
  `/vocal inviter|expulser membre:`, `/vocal transferer membre:`.
- Compteurs : `/compteur creer type:(membres|humains|bots|en-vocal|boosts)` → salon
  vocal verrouillé dont le nom affiche le nombre, mis à jour toutes les 10 min
  (limite Discord : 2 renommages / 10 min par salon).

### 7.16 Réponses automatiques
- `/autoreponse ajouter declencheur: reponse: mode:(contient|exact|commence-par)`,
  `liste`, `supprimer`. Variables `{user}`, `{server}`. Option : réagir avec un emoji
  au lieu de répondre. Anti-boucle : 1 déclenchement / 10 s par salon.

### 7.17 Automatisations
- Une automatisation = 1 déclencheur, jusqu'à 3 conditions, jusqu'à 3 actions.
- Déclencheurs : message envoyé, réaction ajoutée, rôle donné, rôle retiré, entrée en
  vocal, sortie de vocal, arrivée d'un membre.
- Conditions : dans tel salon, a / n'a pas tel rôle, message contient tel texte,
  emoji = tel emoji.
- Actions : envoyer un message (salon ou MP), donner / retirer un rôle, réagir,
  supprimer le message, timeout.
- Création par commande guidée : `/automation creer nom:` puis menus successifs
  (déclencheur → conditions → actions). `liste`, `activer|desactiver`, `supprimer`.
- L'éditeur visuel par blocs viendra avec le dashboard (phase 2).

### 7.18 Statistiques
- Compteurs quotidiens enregistrés : arrivées, départs, messages, minutes en vocal.
- `/stats periode:(7j|30j|90j)` → image avec 4 graphiques ; `/stats membre membre:`
  → messages et minutes en vocal d'un membre.
- Données conservées 1 an.

### 7.19 Mini-jeux (ouverts à tous)
- À deux (défi avec bouton Accepter) : morpion, puissance 4, pierre-feuille-ciseaux.
- Seul : pendu (mots anglais), devine le nombre.
- Interface par boutons ; partie annulée après 2 min d'inactivité.
- Les jeux de groupe de type Mafia ou cache-cache ne sont pas inclus (à rediscuter).

## 8. Qualité et livraison

- Tests Vitest sur la logique pure : parsing des durées, vérifs de hiérarchie,
  numérotation des cas, accès BDD (SQLite en mémoire). Les appels Discord eux-mêmes
  ne sont pas testés automatiquement ; vérification manuelle sur un serveur de test.
- Développement par branche + pull request vers `main`, relecture avant fusion.
- README : création de l'application Discord, intents à activer, `.env`, commandes
  `npm run dev`, `npm run deploy`, `npm start`.

## 9. Ordre de construction (une pull request par étape)

1. Socle (structure, BDD, registre, planificateur, déploiement des commandes) + config
2. Modération + logs + signalement
3. Utilitaires + embeds
4. Bienvenue / départ / boosts
5. Rôles (panneaux, réactions, `/color`)
6. Niveaux et XP
7. Tickets
8. Candidatures
9. Giveaways
10. AutoMod
11. Protection
12. Sauvegardes
13. Vocal (temporaires + compteurs)
14. Réponses automatiques + automatisations
15. Statistiques
16. Mini-jeux

Ensuite : phase 2 = dashboard web (TypeScript, BDD PostgreSQL) ; hébergement
gratuit + Dockerfile.

## 10. Décisions prises par Claude (à vérifier par le propriétaire)

- `/clear` crée un seul `mod_case` (type `clear`, `target_id` nul si aucun membre
  ciblé, nombre de messages supprimés dans la raison).
- `/unban` n'applique pas les règles de hiérarchie (la personne n'est plus sur le
  serveur) ; seulement le niveau admin.
- Pas de double log : une sanction faite par le bot va dans le salon des sanctions ;
  l'événement ban/unban du salon de logs mentionne « via le bot, cas #N » au lieu
  d'un embed complet en double.
- Messages supprimés absents du cache : log quand même avec « contenu inconnu ».
- Anti-spam `/report` : 1 signalement par personne toutes les 60 secondes.
- Commandes disponibles uniquement sur serveur, jamais en MP.

## 11. Laissé au développeur

- Structure interne exacte des fichiers de chaque module.
- Couleurs et mise en forme des embeds.
- Formulation exacte des messages (en anglais).
- Choix de la librairie de parsing des durées (ou implémentation maison).
- Schéma exact des tables des modules 7.4 à 7.19.

- **Anti-nuke** (non tranché par le propriétaire, proposition de Claude retenue) :
  quand une personne dépasse les limites, le bot lui retire tous ses rôles et alerte
  le propriétaire du serveur en MP et dans le salon des sanctions. Réglable plus tard
  via `/protection antinuke action:(strip_roles|kick|ban|alert)`.
