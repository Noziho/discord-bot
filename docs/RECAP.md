# Récapitulatif du projet — Bot Discord gratuit tout-en-un

*Mis à jour le 12/12/2026*

## 1. Le projet en bref

| | |
|---|---|
| **But** | Un bot Discord tout-en-un, comparable aux bots payants (modération, bienvenue, niveaux, tickets, giveaways, protection…), mais **100 % gratuit** : aucune fonction payante, aucune limite. Tu l'héberges toi-même. |
| **Exclu** | La musique (ta décision). |
| **Langue** | Le bot est **entièrement en anglais** : commandes, réponses, logs, code et tests. Seul le README est en français. |
| **Dépôt** | GitHub privé `Noziho/discord-bot`, branche `main` |
| **Dossier local** | `C:\Users\Notizouu\Documents\Discord Bot` |
| **Technique** | TypeScript (strict), Node.js ≥ 22, discord.js 14, base SQLite (fichier `data/bot.db`) via better-sqlite3 + Drizzle, tests Vitest, lint Biome |
| **Configuration** | Par commandes slash pour l'instant. Un dashboard web viendra en phase 2. |
| **Documents** | Conception : `docs/superpowers/specs/2026-12-10-bot-discord-design.md` · Plans : `docs/superpowers/plans/` |

## 2. Décisions prises ensemble

- **TypeScript**, plutôt que Rust ou Python, pour l'écosystème et pour pouvoir partager du code avec le futur dashboard.
- **Modération à deux niveaux.** Les rôles **modérateur** ont `/warn`, `/warnings`, `/unwarn`, `/timeout`, `/untimeout` et `/clear`. Les rôles **admin** ont en plus `/kick`, `/ban` et `/unban`. Les permissions Discord natives donnent aussi accès aux commandes correspondantes.
- **Tous les modules en phase 1**, sauf la musique. Le dashboard web est la phase 2.
- **Anti-nuke** (ma proposition, que tu n'as pas contestée) : quand quelqu'un dépasse les limites, le bot lui retire tous ses rôles et alerte le propriétaire du serveur.
- **Développement avec sous-agents** : pour chaque tâche, un agent code puis un relecteur vérifie, et une relecture finale couvre toute la branche.

## 3. Ce qui est fait — étapes 1 et 2 (fusionnées dans `main`, poussées sur GitHub)

**Le socle**
- Un registre de modules : chaque fonction du bot est un module indépendant, et une erreur dans un module ne fait jamais planter le bot.
- Les permissions sont vérifiées au même endroit pour toutes les commandes. Elles respectent la hiérarchie des rôles : personne ne peut sanctionner quelqu'un au-dessus de lui, ni le propriétaire, ni soi-même.
- Une base SQLite avec migrations et une configuration séparée pour chaque serveur.
- Un planificateur de tâches qui survit aux redémarrages ; il servira aux giveaways, sauvegardes et compteurs.
- Le démarrage du bot, le script `npm run deploy` qui enregistre les commandes, et un README d'installation en français.

**Les commandes des étapes 1–2 (12)**

| Module | Commandes | Accès |
|---|---|---|
| Config | `/config logs`, `modlogs`, `reports`, `modroles add/remove`, `adminroles add/remove`, `dm enable/disable`, `view` | Propriétaire, Administrateur ou « Gérer le serveur » |
| Modération | `/warn`, `/warnings`, `/unwarn`, `/timeout`, `/untimeout`, `/clear` | Modérateur |
| Modération | `/kick`, `/ban`, `/unban` | Admin |
| Signalement | `/report` + clic droit « Report message » | Modérateurs (1 signalement par minute) |

**Fonctionnement automatique**
- **Cas numérotés.** Chaque sanction crée un cas (#1, #2…) par serveur, publié dans le salon des sanctions. La personne sanctionnée reçoit un MP avant la sanction, si l'option est activée.
- **Logs du serveur :** messages supprimés ou modifiés, arrivées et départs (avec l'âge du compte), bans et débans, rôles, salons, pseudos.
- **Pas de doublon :** un ban fait par le bot apparaît dans les logs sous la forme « via the bot, case #N ».

**Qualité**
- 109 tests automatiques passent, et la compilation et le lint ne signalent rien.
- Les relectures ont corrigé plusieurs failles :
  - un `/ban` qui contournait la hiérarchie en cas d'erreur réseau ;
  - un modérateur qui pouvait retirer ses propres avertissements ;
  - les rôles admin du bot qui pouvaient modifier `/config` ;
  - un MP de sanction envoyé alors que Discord refusait la sanction ;
  - l'absence de délai de réponse, qui dépassait la limite de 3 secondes de Discord.
- Sur ton PC, `.npmrc` (`ignore-scripts=true`) évite que npm essaie de compiler SQLite, ce qui demanderait Visual Studio.

**⚠️ Pas encore testé sur un vrai serveur Discord** : il faut que tu crées l'application et mettes le token dans `.env` (voir le README).

## 4. Étape 3 : utilitaires et embeds — terminée (fusionnée dans `main`)

- **Utilitaires (tout le monde, réponses publiques) :** `/user` (compte, arrivée, rôles ; marche aussi hors serveur), `/avatar`, `/server`, `/ping`, `/botinfo`.
- **Embeds (niveau admin ou « Gérer le serveur ») :**
  - `/embed create` : formulaire (titre, description, couleur hex, image http(s), pied de page) puis publication dans le salon choisi.
  - `/embed edit` : formulaire prérempli ; uniquement sur les embeds créés par `/embed create` (les logs et cas de modération sont protégés), dans un salon que tu peux voir.
  - `/embed button add` : jusqu'à 5 boutons par message ; un clic répond un texte visible de la personne seule. Enregistrés en base, ils survivent aux redémarrages.
- Messages d'erreur clairs pour les cas à risque (lien invalide ou d'un autre serveur, embed vide, bouton disparu, salon où le bot ne peut pas écrire, fil archivé).
- 137 tests passent, compilation et lint propres. Relecture finale : 2 problèmes importants trouvés et corrigés (édition de n'importe quel message du bot, bouton fantôme après un échec).
- Plan : `docs/superpowers/plans/2026-12-10-utilitaires-embeds.md`.

## 4 bis. Étape 4 : bienvenue, départ, boosts — terminée (fusionnée dans `main`)

- **`/welcome`** : salon, message avec variables `{user}` `{username}` `{server}` `{count}`, image on/off, fond personnalisé, rôles automatiques (10 max), MP de bienvenue, `test` (aperçu privé).
- **`/goodbye`** : salon, message, image, fond, `test`. **`/boost`** : salon, message, `test`.
- **Image générée** 1024×450 : fond ou couleur, avatar rond, « Welcome {username} », « Member #N ».
- **Sécurité** : les messages ne notifient que le membre concerné (jamais `@everyone`) ; les rôles automatiques puissants (Administrateur, Bannir, Gérer le serveur…) sont refusés, et il faut être au-dessus du rôle pour l'ajouter ; images de fond limitées (8 Mo, 4096 px, 5 s).
- Rôles donnés seulement après acceptation des règles si le serveur l'exige ; bots ignorés ; pendant un raid, l'image est générée en arrière-plan et le fond téléchargé une seule fois.
- 169 tests passent. Relecture finale : 4 problèmes importants corrigés (faille des rôles automatiques, boosts manqués, rôles retardés, lenteur pendant un raid).
- Plan : `docs/superpowers/plans/2026-12-10-bienvenue-depart-boosts.md`.

## 4 ter. Étape 5 : rôles et couleurs — terminée (fusionnée dans `main`)

- **`/roles panel create|add|remove`** : panneau de rôles à boutons ou à menu, modes normal (clic = ajoute/retire), unique (un seul rôle du panneau) ou ajout seul ; 25 rôles max ; le texte du panneau liste les rôles et se met à jour.
- **`/roles reaction add|remove`** : rôles par réaction sur n'importe quel message du serveur (20 max par message).
- **`/color pick`** (modérateurs) : menu de couleurs, une seule à la fois. **`/color palette add|remove`** (admins) : le bot crée un rôle par couleur juste sous le sien (24 max).
- **Sécurité** : jamais de rôle au-dessus du bot ni avec des permissions dangereuses (vérifié à la configuration et à chaque clic) ; il faut être au-dessus du rôle et avoir soi-même toutes ses permissions pour le distribuer (règle ajoutée aussi aux rôles automatiques de bienvenue) ; tout est cloisonné par serveur.
- Clics confirmés tout de suite à Discord et rôles changés en une seule requête (pas d'« interaction échouée » ni de changement à moitié fait) ; nettoyage automatique quand un message ou un rôle est supprimé.
- Code partagé déplacé dans `src/core` (liens de message, couleurs, erreurs Discord, sûreté des rôles).
- 227 tests passent. Relectures : une faille entre serveurs (suppression des rôles par réaction d'un autre serveur) et un risque de gain de permissions corrigés.
- Plan : `docs/superpowers/plans/2026-12-11-roles-couleurs.md`.

## 4 quater. Étape 6 : niveaux et XP — terminée (fusionnée dans `main`)

- **XP** : 15 à 25 XP par message (une fois par minute au plus), 10 XP par minute en vocal (au moins 2 personnes non sourdes, hors salon AFK et hors public d'une scène). Pas d'XP pour les bots, webhooks et messages système. Niveau suivant = 5n² + 50n + 100 XP.
- **`/rank`** (tout le monde) : carte image avec avatar, niveau, rang et barre de progression. **`/top`** : classement par pages de 10 avec boutons ; les ex æquo ont le même rang.
- **`/levels`** (admins) : rôles récompenses (cumulés ou remplacés), salons/catégories/rôles exclus, multiplicateurs par rôle (0,1 à 5, le plus haut s'applique), annonces (même salon, salon choisi ou désactivées, message personnalisable avec `{user}` et `{level}`), `settings`.
- **`/xp give|remove|reset`** (admins) : marche aussi pour un membre parti ; remise à zéro de tout le serveur avec bouton de confirmation.
- **Sécurité** : mêmes règles de rôles qu'à l'étape 5 (vérifiées à la configuration et au moment de donner le rôle) ; les annonces ne mentionnent que le membre concerné.
- Code partagé déplacé dans `src/core` (calcul des niveaux, dessin des cartes, filtre des rôles distribuables, vérification des rôles à la configuration) ; les données XP sont dans `src/db/levels.ts` pour que les giveaways puissent lire les niveaux.
- 256 tests passent. La relecture finale a fait corriger : salons vocaux/catégories impossibles à exclure, XP d'un membre parti impossible à retirer, rangs ex æquo différents entre `/rank` et `/top`, minuterie vocale coûteuse sur un serveur vide.
- Plan : `docs/superpowers/plans/2026-12-11-niveaux-xp.md`.

## 4 quinquies. Étape 7 : tickets — terminée (fusionnée dans `main`)

- **`/tickets`** (admins) : catégories de tickets (25 max, rôles staff, catégorie Discord, message d'accueil avec `{user}`), panneaux (boutons ou menu déroulant, mis à jour tout seuls), salon des transcriptions, `settings`.
- **Ouverture** : salon privé `ticket-0042` (numéro par serveur) visible par l'auteur, le staff de la catégorie, les rôles modérateur/admin du bot et le bot. **Un seul ticket ouvert par personne et par serveur**, toutes catégories confondues, et 60 s d'attente après une fermeture (anti-flood).
- **Dans le ticket** : bouton « Claim » (staff), bouton « Close » (auteur ou staff, avec confirmation), `/ticket add|remove|rename|close`.
- **Fermeture** : transcription HTML (2000 derniers messages, 8 Mo max en pièce jointe) envoyée dans le salon des transcriptions et en MP à l'auteur, puis salon supprimé après 10 s. Au redémarrage, le bot termine les fermetures interrompues et libère les tickets dont le salon a été supprimé pendant qu'il était éteint.
- **Sécurité** : la transcription échappe tout le HTML (aucun script) ; seul le message d'accueil mentionne l'auteur et les rôles staff ; les identifiants dans les boutons sont revérifiés (salon, serveur, statut).
- 313 tests passent. Les relectures ont fait corriger : réservations perdues si l'ouverture échouait, modérateurs du bot sans accès aux tickets, transcription perdue si le message de fermeture échouait, possibilité de retirer le bot de son propre ticket, auteur bloqué à vie si son salon était supprimé bot éteint.
- Plan : `docs/superpowers/plans/2026-12-12-tickets.md`.

## 4 sexies. Étape 8 : candidatures — terminée (fusionnée dans `main`)

- **`/application`** (admins) : `create` (nom, salon des réponses, rôle facultatif), `edit`, `question add|remove` (5 questions de 45 caractères au plus), `panel` (bouton « Apply »), `view`, `list`, `delete`.
- **Postuler** : le membre clique sur « Apply », remplit un formulaire Discord ; sa candidature arrive dans le salon staff avec les boutons Accept / Reject. **Une seule candidature en attente par personne et par serveur.**
- **Décision** : les modérateurs/admins du bot (et administrateurs, propriétaire) acceptent ou refusent, avec une raison facultative ; on ne peut pas juger sa propre candidature. Le candidat reçoit un MP et le rôle s'il est accepté (revérifié au moment de le donner). Le message staff passe en vert ou rouge.
- **Robustesse** : si le message staff ou son salon disparaît (suppression, `/clear`, bot éteint), le membre est débloqué ; deux membres du staff qui décident en même temps → une seule décision.
- 358 tests passent. Les relectures ont fait corriger : membre bloqué à vie après un plantage ou un `/clear`, auto-validation par le staff, README enregistré dans un mauvais encodage.
- Plan : `docs/superpowers/plans/2026-12-12-candidatures.md`.

## 4 septies. Étape 9 : giveaways — terminée (fusionnée dans `main`)

- **`/giveaway`** (modérateurs du bot) : `start` (lot, durée de 1 min à 60 jours, 1 à 20 gagnants, salon, rôle requis, niveau requis), `end`, `reroll`, `list`, `cancel`. 25 giveaways en cours au plus par serveur.
- **Participer** : bouton « Enter » ouvert à tous (un second clic retire la participation) ; le rôle et le niveau requis sont vérifiés à l'entrée puis revérifiés au tirage.
- **Fin** : tirage automatique à l'heure prévue grâce au planificateur (même après un redémarrage) ou anticipé avec `/giveaway end`. Seuls les participants encore sur le serveur, qui remplissent toujours les conditions, peuvent gagner ; seuls les gagnants sont mentionnés. Si Discord est indisponible à ce moment-là, la fin est retentée toutes les 5 minutes.
- **Robustesse** : fin automatique et `/giveaway end` en même temps → un seul tirage ; message ou salon supprimé → giveaway annulé avec sa tâche.
- Les modules ont maintenant un crochet `setup` appelé au démarrage (utilisé par les giveaways pour s'inscrire auprès du planificateur).
- 396 tests passent. Les relectures ont fait corriger : giveaways possibles dans des fils de discussion, participants exclus en silence si Discord limitait la récupération des membres, giveaway bloqué ouvert à vie après un échec, heure de fin fausse après un `end` anticipé, message revenu à « ouvert » sur un clic au mauvais moment.
- Plan : `docs/superpowers/plans/2026-12-12-giveaways.md`.

## 4 octies. Étape 10 : AutoMod — terminée (fusionnée dans `main`)

- **`/automod`** (admins) : `enable`/`disable` par filtre, `action` (supprimer, + avertissement, + timeout de 1 min à 28 j, 10 min par défaut), `exempt add|remove` (rôles et salons), `words add|remove|list`, `links allow|remove|list`, `view`.
- **Filtres** (tous désactivés au départ) : mots interdits (mot entier), invitations Discord, liens (domaines autorisés + Tenor et les domaines de Discord toujours autorisés, sauf les invitations), spam (plus de 5 messages en 5 s), mentions de masse (plus de 5), majuscules (plus de 70 % sur plus de 10 lettres, emojis ignorés), messages répétés (3e message identique de 5 caractères ou plus en 60 s). Les messages modifiés et transférés sont vérifiés aussi.
- **Sanctions** : un avertissement ou un timeout crée un vrai cas (visible dans `/warnings`, retirable avec `/unwarn`) ; une seule sanction par membre toutes les 10 s ; chaque déclenchement est logué dans le salon des sanctions. Le staff du bot est toujours exempté.
- Le code des cas de modération est maintenant partagé dans `src/db/mod-cases.ts`.
- 438 tests passent. Les relectures ont fait corriger : liens autorisés supprimés à cause d'une ponctuation, contournement par `/discord.gg/` dans un lien, ordre des filtres, mémoire du suivi anti-spam, messages transférés non vérifiés, emojis personnalisés comptés comme majuscules, GIF et pièces jointes Discord supprimés, « gg » répété sanctionné, log qui annonçait un timeout raté.
- Plan : `docs/superpowers/plans/2026-12-12-automod.md`.

## 4 nonies. Étape 11 : Protection — terminée (fusionnée dans `main`)

- **`/protection`** : `antiraid` (admins), `antinuke`, `botblock`, `trust add|remove` (**propriétaire seulement**), `view`. Tout est désactivé par défaut.
- **Anti-raid** : plus de 10 arrivées en 10 s → mode raid 10 min ; les arrivants sont exclus 1 h ou expulsés ; une alerte mentionne les rôles du staff dans le salon des sanctions ; pas de message de bienvenue ni de rôles automatiques pendant le raid. Option : expulser les comptes de moins de N jours.
- **Blocage des bots** : un bot ajouté par quelqu'un hors de la liste de confiance est expulsé.
- **Anti-nuke** : plus de 3 suppressions de salons, 3 suppressions de rôles ou 5 bans en 1 min par une même personne → retrait de ses rôles (un bot est expulsé), alerte au propriétaire en MP et dans le salon des sanctions, qui dit honnêtement ce qui n'a pas pu être fait. Le propriétaire, la liste de confiance (bots compris) et le bot lui-même ne sont jamais visés. Le bot doit avoir « Voir les logs du serveur ».
- 463 tests passent. Les relectures ont fait corriger : alerte anti-nuke qui annonçait un succès en cas d'échec ou de retrait partiel, autres bots impossibles à exempter, messages de bienvenue envoyés aux raiders, texte de refus du propriétaire.
- Plan : `docs/superpowers/plans/2026-12-12-protection.md`.

## 4 decies. Étape 12 : Sauvegardes — terminée (fusionnée dans `main`)

- **`/backup`** : `create`, `list`, `info` (admins) ; `delete`, `schedule`, `load` (**propriétaire seulement**).
- Contenu : paramètres du serveur, rôles (permissions, couleurs, ordre), catégories et salons avec leurs permissions, emojis et stickers (images dans `data/backups/<serveur>/`, partagées entre sauvegardes). Ni messages ni membres. 30 sauvegardes gardées par serveur.
- Automatique : `/backup schedule hours:` (1–168, 0 = désactivé, désactivé par défaut).
- Chargement : confirmation par bouton (60 s), le bot doit être Administrateur ; supprime les salons et les rôles qu'il peut gérer puis reconstruit le serveur ; bilan envoyé en MP au propriétaire.
- Sauvegarde manuelle limitée à une toutes les 10 min par serveur (sinon un admin pourrait chasser les 30 bonnes sauvegardes).
- 492 tests passent. Les relectures ont fait corriger : sauvegardes automatiques qui se réactivaient toutes seules ou se dédoublaient, une sauvegarde abîmée qui faisait échouer création et suppression, permissions du bot non vérifiées avant de tout supprimer, paramètres du serveur perdus d'un bloc, ordre des rôles, débit vocal trop haut, rafale de sauvegardes manuelles.
- Plan : `docs/superpowers/plans/2026-12-12-backups.md`.

## 4 undecies. Étape 13 : Vocal — terminée (fusionnée dans `main`)

- **Salons temporaires** : `/voice hub create category:` (admins) crée un salon « ➕ Create a channel » ; qui le rejoint reçoit son propre salon vocal, supprimé dès qu'il n'y reste plus d'humain. 10 hubs max par serveur.
- Commandes du créateur (dans son salon) : `/voice rename|limit|lock|unlock|invite|kick|transfer`. `kick` est réservé aux modérateurs et sort seulement du salon vocal, jamais du serveur. Renommage limité à 2 par 10 min (limite Discord), refusé tout de suite avec le délai.
- **Compteurs** : `/counter create type:` (members, humans, bots, voice, boosts) crée un salon vocal verrouillé « Members: 123 », mis à jour toutes les 10 min. 10 max par serveur.
- 515 tests passent (35 commandes). Les relectures ont fait corriger : salon jamais supprimé quand un bot en sortait en dernier, serveur indisponible au démarrage qui perdait ses salons temporaires et compteurs, hubs supprimés hors ligne qui bloquaient la limite, nom coupé au milieu d'un emoji, rafraîchissements qui se chevauchaient, `/counter create` trop lent sur un gros serveur, permission « Gérer les rôles » oubliée.
- Plan : `docs/superpowers/plans/2026-12-12-voice.md`.

## 4 duodecies. Étape 14 : Réponses automatiques et automatisations — terminée (fusionnée dans `main`)

- **`/autoresponse`** `add|list|remove` (admins) : le bot répond ou réagit quand un message contient / est / commence par un texte. Variables `{user}`, `{server}`. 1 réponse / 10 s par salon, 50 max par serveur.
- **`/automation`** `create|condition|action|list|enable|disable|delete` (admins) : 1 déclencheur (message, réaction, rôle donné/retiré, entrée/sortie de vocal, arrivée), jusqu'à 3 conditions et 3 actions, 25 max par serveur. Créée désactivée ; combinaisons absurdes refusées ; une automatisation agit au plus 1 fois / 5 s par membre (anti-boucle) ; jamais de timeout sur le staff ; « supprimer le message » seulement avec le déclencheur message.
- Lecture d'emoji déplacée dans `src/core/emoji.ts` (partagée avec les rôles).
- 555 tests passent (37 commandes). Les relectures ont fait corriger : `send` vers un salon que l'admin ne voit pas, déclencheurs de rôle ratés pour les membres pas en cache, timeout possible sur le staff, suppression par simple réaction d'un message d'admin, liste des réponses coupée, déclencheur vide qui répondait à tout.
- Plan : `docs/superpowers/plans/2026-12-13-automations.md`.

## 4 terdecies. Étape 15 : Statistiques — terminée (fusionnée dans `main`)

- Le bot compte chaque jour (UTC) : arrivées, départs, messages (par serveur et par membre), minutes en vocal (hors bots et salon AFK). Données gardées 1 an.
- **`/stats server period:(7d|30d|90d)`** (tous, public, 1 fois / 10 s par membre) : image avec 4 graphiques en barres et leurs totaux. **`/stats member`** (privé) : messages et temps en vocal d'un membre.
- 586 tests passent (38 commandes). Les relectures ont fait corriger : graduations fausses sur les petites échelles (« 0, 0, 1, 1, 1 » sur un serveur neuf), une phrase fausse du README sur la précision du vocal, deux écritures séparées par message regroupées.
- Plan : `docs/superpowers/plans/2026-12-13-stats.md`.

## 4 quattuordecies. Étape 16 : Mini-jeux — terminée (fusionnée dans `main`)

- **`/game`** (tous) : `tictactoe`, `connect4`, `rps` contre un adversaire (défi public avec boutons Accepter / Refuser), `hangman` (mots anglais, 6 erreurs, lettres dans deux menus A–M / N–Z) et `guess` (1 à 100 en 7 essais, saisie dans une fenêtre). Tout se joue avec des boutons ; partie ou défi annulé après 2 min sans action ; une seule partie à la fois par personne.
- Parties gardées en mémoire seulement (pas de table).
- 647 tests passent (39 commandes). Les relectures ont fait corriger : clics laissés sans réponse (« Interaction failed »), le 2ᵉ joueur de pierre-feuille-ciseaux ne voyait pas son choix confirmé, écran de victoire de « devine le nombre » sans le nombre et avec des essais restants faux, fenêtre de saisie qui ne repoussait pas l'annulation.
- Plan : `docs/superpowers/plans/2026-12-13-minigames.md`.

## 5. Ce qu'il reste à faire

| # | Étape | Contenu |
|---|---|---|
| Phase 2 | Dashboard web | Configuration par site web (base PostgreSQL) |
| Ensuite | Hébergement | Hébergement gratuit et Dockerfile |

Chaque étape suit le même cycle : un plan détaillé, ta validation, une branche, le développement avec sous-agents et relectures, une relecture finale, puis la fusion dans `main` et l'envoi sur GitHub.

## 6. Ce que tu dois faire de ton côté

1. Créer l'application sur le portail développeur Discord et activer les intents **Server Members** et **Message Content**.
2. Remplir `.env` (à partir de `.env.example`) avec `DISCORD_TOKEN`, `CLIENT_ID` et `DEV_GUILD_ID` (ton serveur de test).
3. Lancer `npm install`, puis `npm run deploy`, puis `npm run dev`, et tester les commandes. Me remonter les erreurs éventuelles.

## 7. Points connus, à traiter plus tard

- Quelques tests manquent sur la partie qui dialogue avec Discord : logs, signalements, commandes. La logique, elle, est testée.
- Le planificateur exécute chaque tâche une seule fois : une tâche en erreur ou bloquée plus de 60 s n'est pas relancée (les giveaways retentent leur fin eux-mêmes en cas d'échec).
- Le script `scripts/` n'est pas vérifié par `npm run build`.
- Sur Windows, l'arrêt propre (Ctrl+C) n'est garanti qu'avec `npm start`, pas avec `npm run dev`.
- Étape 12 : jamais testé sur un vrai serveur ; pas de tests sur la partie Discord (capture, chargement) ; le chargement remplace (pas de fusion) et les réglages des autres modules pointant vers des salons ou rôles supprimés sont à refaire ; les membres ne récupèrent pas leurs rôles ; rôles au-dessus du bot et rôles gérés gardés ; salons communautaires dupliqués ; un redémarrage pendant un chargement laisse le serveur à moitié reconstruit ; une sauvegarde automatique qui dépasse 60 s puis un redémarrage arrête les automatiques ; une permission de salon visant un membre parti pourrait faire échouer ce salon (non vérifié) ; sauvegardes non purgées quand le bot quitte un serveur.
- Étape 13 : jamais testé sur un vrai serveur ; pas de tests sur la partie Discord des salons temporaires ; le propriétaire parti reste propriétaire ; limiteur de renommage et anti-spam de création remis à zéro au redémarrage ; un renommage raté compte quand même ; `lock` n'empêche pas un rôle autorisé par la catégorie ; copier les permissions de la catégorie peut échouer si le bot n'a pas ces permissions (non Administrateur) ; compteur jusqu'à 10 min de retard ; une sauvegarde rechargée recrée les salons temporaires/compteurs sans les reconnaître.
- Étape 14 : jamais testé sur un vrai serveur ; pas de tests sur la partie Discord (événements, moteur) ; commandes à options au lieu de menus successifs ; conditions/actions non modifiables (supprimer et recréer) ; délais anti-boucle remis à zéro au redémarrage ; un message supprimé par l'AutoMod peut quand même déclencher ; un timeout d'automatisation crée un cas mais ni log ni MP ; deux automatisations qui se renvoient un rôle tournent indéfiniment à 1 fois / 5 s.
- Étape 15 : jamais testé sur un vrai serveur ; pas de tests sur les événements et la commande ; jours en UTC (0 h 30 en France compte pour la veille) ; rien compté avant l'installation ni bot éteint ; vocal relevé une fois par minute et compte aussi les membres seuls ou en sourdine (différent de l'XP vocale) ; un message supprimé par l'AutoMod est quand même compté ; statistiques des serveurs quittés gardées jusqu'à la purge d'un an.
- Étape 16 : jamais testé sur un vrai serveur ; pas de tests sur les clics (seulement la logique et l'affichage) ; parties perdues au redémarrage ; une seule partie à la fois même sur deux serveurs ; pas de bouton pour abandonner ni annuler son défi (attendre 2 min) ; pas de limite sur le nombre de défis envoyés ; si le bot ne peut plus modifier le message, les vieux boutons restent affichés (ils répondent « no longer available »).
- Étape 11 : pas de tests sur la partie Discord de la protection ; mode raid et compteurs anti-nuke remis à zéro au redémarrage ; un ban fait avec `/ban` du bot ne compte pas dans l'anti-nuke ; limites comptées par type (les expulsions et le « prune » ne comptent pas) ; un modérateur qui bannit plus de 5 raiders en 1 min sans être en confiance perd ses rôles ; l'alerte de raid ne dit pas si des actions ont échoué ; les 11 premières arrivées d'un raid et les comptes trop jeunes reçoivent quand même le message de bienvenue.
- Étape 10 : pas de tests sur la partie Discord de l'AutoMod (messages, transferts, timeouts) ; suivi anti-spam remis à zéro au redémarrage ; l'XP des niveaux reste gagnée pour un message supprimé ; mots interdits contournables par la mise en forme ou les variantes (l33t) ; le filtre Liens ne voit que les liens en `http(s)://` (activer aussi « Discord invites ») ; une rafale de spam poste un log par message supprimé ; les modérateurs qui n'ont que les permissions natives Discord (sans rôle du bot) sont filtrés comme les autres.
- Étape 9 : pas de tests sur la partie Discord des giveaways (boutons, fin, reroll) ; un message supprimé pendant que le bot est éteint n'annule pas le giveaway (le résultat est posté dans le salon) ; un plantage entre l'envoi du message et son enregistrement laisse un giveaway fantôme (à annuler avec `/giveaway cancel`) ; les giveaways terminés ne sont jamais purgés ; deux rerolls simultanés peuvent annoncer deux fois la même personne.
- Étape 8 : pas de tests sur la partie Discord des candidatures ; un membre refusé peut repostuler tout de suite ; supprimer une candidature efface les candidatures en attente sans prévenir les candidats ; si un admin remplace une question pendant qu'un membre remplit le formulaire, ses réponses peuvent être rangées sous la mauvaise question.
- Étape 7 : pas de tests sur la partie Discord des tickets (boutons, fermeture) ; modifier les rôles staff d'une catégorie ne change pas les tickets déjà ouverts ; une transcription peut être perdue si le bot plante pendant les 10 s de fermeture ; l'attente de 60 s et la limite de renommage sont remises à zéro au redémarrage.
- Étape 6 : une nouvelle récompense n'est donnée qu'au prochain passage de niveau ; `/xp reset` de tout le serveur ne retire pas les rôles déjà donnés ; la mémoire du délai entre messages n'est jamais vidée (petite) ; la carte `/rank` utilise les polices système.
- Étape 5 : les panneaux/réactions d'un salon supprimé ou d'un serveur quitté restent en base ; après suppression d'un rôle, son bouton reste affiché jusqu'à la prochaine modification du panneau ; `/roles reaction remove` peut demander l'emoji exact affiché (❤ / ❤️) ; rôles de couleur à placer à la main si le bot n'a pas pu les déplacer.
- Étape 4 : seul le premier boost d'une personne est remercié ; polices système (installer une police sur Linux) ; n'ajouter que des URL de fond fiables.
- Étape 3 : pas de `/embed button remove` ; les boutons d'un message supprimé restent en base ; l'âge du compte s'affiche en jours (« 1826d ago ») ; détails cosmétiques sur `/user` (liste de rôles très longue).
