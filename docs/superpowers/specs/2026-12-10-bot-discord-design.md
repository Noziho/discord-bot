# Bot Discord multi-fonctions — Conception (phase 1 : socle + modération)

Date : 2026-12-10
Statut : en attente de validation

## 1. Intention

Un bot Discord « tout-en-un » comparable à Nova (novax.gg) — modération, bienvenue,
niveaux, tickets, giveaways, musique, etc. — mais **entièrement gratuit** : aucune
fonction payante, aucune limite artificielle. Le propriétaire l'héberge lui-même.

Le projet complet est gros (une vingtaine de modules + un dashboard web). Il est donc
découpé en phases ; **ce document couvre l'architecture générale et la phase 1**.
Chaque phase suivante aura sa propre conception courte avant d'être construite.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs (phase 1)**
- Un socle solide sur lequel tous les modules futurs se branchent de la même façon.
- Configuration par serveur via commandes slash.
- Module modération complet et utilisable au quotidien.

**Non-objectifs (phase 1)**
- Dashboard web (projet ultérieur).
- Autres modules (bienvenue, niveaux, tickets, musique…) — phases suivantes.
- Sharding (inutile sous ~2 500 serveurs).
- Traduction multilingue : messages en français uniquement.

**Anti-objectifs (échec même si « ça marche »)**
- Toute fonction bloquée derrière un paiement ou une limite.
- Une erreur dans une commande qui fait planter tout le bot.
- Un modérateur qui peut sanctionner quelqu'un au-dessus de lui dans la hiérarchie.
- Reprendre le nom, le logo ou l'apparence de Nova : le bot a sa propre identité
  (nom à choisir par le propriétaire, configuré dans le portail développeur Discord).

## 3. Approches envisagées

| Approche | Compromis | Décision |
|---|---|---|
| **TypeScript + discord.js v14** | Écosystème le plus large (musique, images, BDD), même langage que le futur dashboard ; ~100-200 Mo RAM | **Retenue par le propriétaire** |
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
  modules/
    config/             /config …
    moderation/         /ban /kick /timeout /warn /warnings /unwarn /clear /unban
    logs/               écoute des événements → salon de logs
    report/             /report + menu contextuel « Signaler le message »
scripts/
  deploy-commands.ts    enregistre les commandes (serveur de dev ou global)
tests/
```

**Contrat de module** : chaque module exporte un objet `Module` avec ses commandes
(définition + handler) et ses écouteurs d'événements. Ajouter un module = créer un
dossier et l'ajouter à la liste du registre. Aucun module n'importe un autre module ;
ils partagent seulement `core/` et `db/`.

**Robustesse** : chaque handler est exécuté dans un `try/catch` du registre ; en cas
d'erreur, l'utilisateur reçoit un message éphémère « Une erreur est survenue » et
l'erreur est loguée. `unhandledRejection` / `uncaughtException` sont logués sans
arrêter le processus (sauf erreur fatale au démarrage).

**Intents** : Guilds, GuildMembers*, GuildMessages, MessageContent*, GuildModeration,
GuildVoiceStates. (*) intents privilégiés à activer dans le portail développeur —
nécessaires pour les logs (contenu des messages supprimés/édités, arrivées/départs).

**Multi-serveurs** : toute donnée est rattachée à un `guild_id`. Le bot peut être
utilisé sur plusieurs serveurs sans changement.

## 6. Données (phase 1)

- `guild_config` : `guild_id` (PK), `log_channel_id`, `mod_log_channel_id`,
  `report_channel_id`, `mod_role_ids` (JSON), `admin_role_ids` (JSON),
  `dm_on_sanction` (bool, défaut vrai),
  `updated_at`. Une ligne créée à la volée au premier besoin.
- `mod_case` : `id`, `guild_id`, `case_number` (incrémental **par serveur**), `type`
  (ban/unban/kick/timeout/untimeout/warn/unwarn/clear), `target_id`, `moderator_id`,
  `reason`, `duration_seconds` (nullable), `created_at`, `active` (pour les warns
  retirés).

## 7. Fonctions de la phase 1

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

## 8. Qualité et livraison

- Tests Vitest sur la logique pure : parsing des durées, vérifs de hiérarchie,
  numérotation des cas, accès BDD (SQLite en mémoire). Les appels Discord eux-mêmes
  ne sont pas testés automatiquement ; vérification manuelle sur un serveur de test.
- Développement par branche + pull request vers `main`, relecture avant fusion.
- README : création de l'application Discord, intents à activer, `.env`, commandes
  `npm run dev`, `npm run deploy`, `npm start`.

## 9. Feuille de route (hors périmètre de ce document)

2. Membres : bienvenue/départ avec image, niveaux & XP + récompenses, rôles par
   réaction, constructeur d'embeds, `/color`.
3. Tickets (prise en charge, fermeture, transcriptions), giveaways.
4. Protection : AutoMod, anti-raid, sauvegardes de serveur.
5. Musique (Lavalink), mini-jeux, statistiques, automatisations.
6. Dashboard web (TypeScript, même dépôt ou dépôt voisin, BDD PostgreSQL).
7. Hébergement gratuit + Dockerfile.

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
- Formulation exacte des messages (en français).
- Choix de la librairie de parsing des durées (ou implémentation maison).
