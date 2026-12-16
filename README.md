# discord-bot

Bot Discord multi-fonctions et gratuit (modération pour commencer, d'autres modules ensuite).
Ce guide est pensé pour le propriétaire du bot, pas besoin d'être développeur.

## 1. Créer l'application sur Discord

1. Va sur le [portail développeur Discord](https://discord.com/developers/applications) et clique sur **New Application**.
2. Donne un nom à ton bot, puis valide.
3. Dans **General Information**, copie l'**Application ID** : c'est ton `CLIENT_ID`.
4. Ouvre l'onglet **Bot** :
   - clique sur **Reset Token** puis copie le token : c'est ton `DISCORD_TOKEN`. Ne le partage jamais et ne le publie nulle part ;
   - dans **Privileged Gateway Intents**, active **Server Members Intent** et **Message Content Intent**, puis enregistre.

## 2. Inviter le bot sur ton serveur

Remplace `<CLIENT_ID>` par ton Application ID et ouvre le lien dans ton navigateur :

```
https://discord.com/oauth2/authorize?client_id=<CLIENT_ID>&scope=bot%20applications.commands&permissions=8
```

Ce lien demande les scopes `bot` et `applications.commands`, avec la permission Administrateur (`permissions=8`).
Choisis ton serveur et autorise.

## 3. Configurer le projet

Il faut [Node.js](https://nodejs.org/) version 22 ou plus récente.

1. Copie `.env.example` en `.env`.
2. Remplis `.env` :
   - `DISCORD_TOKEN` : le token du bot (étape 1) ;
   - `CLIENT_ID` : l'Application ID (étape 1) ;
   - `DEV_GUILD_ID` (optionnel) : l'identifiant de ton serveur de test (voir plus bas) ;
   - `DATABASE_PATH` : chemin de la base de données (défaut `./data/bot.db`) ;
   - `LOG_LEVEL` : niveau de logs (défaut `info`).
3. Installe les dépendances :

```
npm install
```

## 4. Déployer les commandes

```
npm run deploy
```

- Si `DEV_GUILD_ID` est rempli, les commandes sont enregistrées **uniquement sur ce serveur** et apparaissent **instantanément**. Idéal pour tester.
  (Pour obtenir l'ID : Paramètres Discord > Avancés > Mode développeur, puis clic droit sur le serveur > Copier l'identifiant.)
- Si `DEV_GUILD_ID` est vide, les commandes sont déployées **globalement** sur tous les serveurs du bot. Cela peut prendre jusqu'à environ une heure avant qu'elles apparaissent.

Relance cette commande chaque fois que les commandes du bot changent.

## 5. Lancer le bot

- Développement (redémarre automatiquement à chaque modification) :

```
npm run dev
```

- Production :

```
npm run build && npm start
```

Quand tout va bien, la console affiche `Logged in as <nom du bot>`.

Pour que le bot tourne 24 h/24 sur un serveur Linux, suis le guide [docs/HEBERGEMENT.md](docs/HEBERGEMENT.md).

Pour arrêter le bot, fais Ctrl+C : il termine la tâche planifiée en cours (5 s au plus), se déconnecte de Discord et ferme la base, puis s'arrête (10 s au plus). Sur Windows, cet arrêt propre n'est garanti qu'avec `npm start` : `npm run dev` coupe souvent le bot net, ce qui est sans danger pour la base.

## 6. Tests

```
npm test
```

## Rôles et couleurs

- `/roles panel create|add|remove` : panneaux de rôles avec boutons ou menu (modes normal, unique ou ajout seul).
- `/roles reaction add|remove` : donne un rôle quand on réagit à un message avec un émoji.
- `/color pick` : les modérateurs choisissent leur couleur de pseudo dans la palette du serveur.
- `/color palette add|remove` : gère la palette (24 couleurs maximum, réservé aux administrateurs).

## Niveaux

- Chaque message gagne de l'XP (délai de 60 s entre deux gains) ; le vocal en rapporte aussi, à condition d'être au moins deux dans le salon (membres AFK et sourds exclus).
- Formule : passer du niveau N au suivant demande `5·N² + 50·N + 100` XP.
- `/rank [member]` : carte de rang ; `/top [page]` : classement paginé.
- `/levels reward add|remove|mode` : rôles donnés à un niveau (cumulés ou remplacés).
- `/levels exclude add|remove` : salons et rôles qui ne gagnent pas d'XP.
- `/levels multiplier set|remove` : multiplicateur d'XP par rôle (0,1 à 5).
- `/levels announce` : annonces de niveau (même salon, salon dédié ou désactivées) et message personnalisé (`{user}`, `{level}`).
- `/levels settings` : récapitulatif de la configuration.
- `/xp give|remove|reset` : ajuste l'XP d'un membre ; `/xp reset` sans membre remet tout le serveur à zéro (avec confirmation).

## Tickets

Les membres ouvrent un ticket (un salon privé) depuis un panneau ; le staff le prend en charge puis le ferme, et une transcription HTML est conservée.

1. Crée au moins une catégorie : `/tickets category add name:<nom> staff_role:<rôle>` (options : `parent` pour ranger les salons dans une catégorie Discord, `message` pour le message d'accueil, `{user}` mentionne le membre). Jusqu'à 25 catégories ; `/tickets category edit` et `/tickets category remove` les modifient.
2. Choisis le salon des transcriptions : `/tickets transcripts channel:<salon>` (le bot doit pouvoir y voir, écrire et joindre des fichiers).
3. Poste un panneau : `/tickets panel create channel:<salon>`. Une seule catégorie donne un bouton, plusieurs donnent un menu. `/tickets settings` résume la configuration.

Pour ouvrir un ticket, le membre remplit un petit formulaire avec la raison (500 caractères max). La raison s'affiche dans le ticket ; à la fermeture, le salon des transcriptions reçoit le pseudo de l'auteur au moment de l'ouverture, la date et l'heure d'ouverture et de fermeture, et la raison.

Qui est staff : les membres qui ont un des rôles staff de la catégorie du ticket, plus les modérateurs et admins du bot (rôles `/config`, Administrateur, propriétaire du serveur).

Dans un ticket : le bouton « Claim » prend le ticket en charge (staff), « Close » demande une confirmation (auteur ou staff). `/ticket add|remove|rename|close` fait de même au clavier (ajout et retrait de membres, renommage, fermeture). À la fermeture, la transcription est envoyée dans le salon des transcriptions (s'il est configuré), puis le salon est supprimé 10 secondes après.

Numérotation : les salons s'appellent `ticket-0001`, `ticket-0002`, etc. ; le numéro augmente par serveur. Chaque personne n'a qu'un seul ticket ouvert à la fois par serveur, toutes catégories confondues.

## Candidatures

Les membres postulent depuis un panneau ; le staff accepte ou refuse depuis un salon dédié, et le candidat reçoit la réponse en message privé.

1. Crée une candidature : `/application create name:<nom> channel:<salon staff>` (option `role` : rôle donné automatiquement à l'acceptation).
2. Ajoute les questions : `/application question add application:<nom> question:<texte>` (5 au maximum).
3. Poste le panneau : `/application panel application:<nom> channel:<salon>` (option `description`).

`/application view`, `list`, `edit`, `question remove` et `delete` servent à consulter et modifier les candidatures.

Qui peut accepter ou refuser : les modérateurs et admins du bot (rôles de `/config`), les administrateurs et le propriétaire du serveur. Le staff peut ajouter une raison facultative, transmise au candidat. Chaque personne n'a qu'une seule candidature en attente à la fois par serveur.

## Giveaways

Les modérateurs et admins du bot lancent des tirages au sort.

1. Lance-en un : `/giveaway start prize:<lot> duration:<durée>` (ex. `30m`, `2h`, `1d12h`). Options : `winners` (1 à 20), `channel`, `required_role`, `required_level`.
2. Les membres cliquent sur le bouton « Enter » pour participer ; un second clic les retire. Les conditions (rôle, niveau) sont vérifiées à l'entrée.
3. Le tirage a lieu automatiquement à l'heure de fin, même après un redémarrage du bot : les gagnants sont annoncés en réponse au message du giveaway.

`/giveaway list` affiche les giveaways en cours ; `end id:<n>` termine un giveaway tout de suite ; `reroll id:<n>` (option `winners`) tire de nouveaux gagnants parmi les participants restants ; `cancel id:<n>` annule un giveaway en cours. Toutes ces commandes sont réservées aux modérateurs.

## AutoMod

Les admins du bot configurent un filtrage automatique des messages avec `/automod`. Le staff (modérateurs et admins du bot, administrateurs, propriétaire) n'est jamais filtré.

Filtres (tous désactivés par défaut) : « Banned words » (mots interdits), « Discord invites » (invitations Discord), « Links » (liens hors domaines autorisés ; `tenor.com`, `discord.com`, `discordapp.com` et `discordapp.net` sont toujours autorisés, sauf pour les invitations, qui ne le sont qu'avec une entrée explicite de `/automod links allow`), « Spam » (les messages à partir du 6e dans la fenêtre de 5 s sont supprimés ; les 5 premiers restent), « Mass mentions » (plus de 5 mentions), « Caps » (plus de 10 lettres, dont plus de 70 % en majuscules), « Repeated messages » (même message 3 fois en 60 s).

- `/automod enable` et `disable` (option `filter`, à choisir dans la liste) activent ou coupent un filtre.
- `/automod action filter:<filtre dans la liste> action:<delete|warn|timeout> [duration:<durée>]` : le message est toujours supprimé ; `warn` ajoute un avertissement (cas de modération), `timeout` exclut temporairement le membre (1 minute à 28 jours). Un membre ne reçoit qu'une sanction toutes les 10 s : les messages suivants sont seulement supprimés.
- `/automod words add|remove|list` gère les mots interdits ; `/automod links allow|remove|list` gère les domaines autorisés (sous-domaines inclus).
- `/automod exempt add|remove` exempte un rôle, un salon ou une catégorie ; `/automod view` affiche la configuration.

Chaque intervention est publiée dans le salon des sanctions (`/config modlogs`), et le membre reçoit un MP si les MP de sanction sont activés. Le bot a besoin des permissions « Gérer les messages » et « Exclure temporairement des membres ».

## Protection

Les admins du bot configurent la protection du serveur avec `/protection`. Tout est désactivé par défaut. Le propriétaire du serveur, le bot et les membres de la liste de confiance sont exemptés de l'anti-nuke et du blocage des bots seulement : ils ne le sont ni de l'anti-raid ni de l'âge minimum du compte.

- `/protection antiraid enabled:<oui|non> [action:<timeout|kick>] [min_account_age:<0-365>]` : plus de 10 arrivées en 10 s déclenchent le mode raid pendant 10 minutes. Les 11 arrivées qui l'ont déclenché et toutes les suivantes pendant le mode raid sont exclues 1 h (`timeout`, par défaut) ou expulsées (`kick`). Une seule alerte est publiée par raid, avec mention des rôles modérateur et admin du bot. `min_account_age` (en jours, 0 = désactivé) expulse à l'arrivée les comptes plus jeunes, même hors mode raid et même si l'anti-raid est désactivé. Les bots et les comptes expulsés pour leur âge ne comptent pas dans les 10 arrivées.
- `/protection antinuke` (propriétaire uniquement) : si un membre supprime plus de 3 salons, plus de 3 rôles ou bannit plus de 5 membres en 1 minute, le bot lui retire tous les rôles qu'il peut retirer (ou expulse l'auteur si c'est un bot) et prévient le propriétaire en MP et dans le salon des sanctions.
- `/protection botblock` (propriétaire uniquement) : un bot ajouté par quelqu'un qui n'est ni le propriétaire ni dans la liste de confiance est expulsé.
- `/protection trust add|remove` (propriétaire uniquement) gère la liste de confiance (25 membres au maximum, bots compris : le propriétaire peut ainsi exempter ses bots de modération ou d'utilitaires de l'anti-nuke et du blocage des bots) ; `/protection view` affiche la configuration.

Les alertes sont publiées dans le salon des sanctions (`/config modlogs`). Le bot a besoin des permissions « Voir les logs du serveur », « Gérer les rôles », « Expulser des membres » et « Exclure temporairement des membres », et son rôle doit être placé au-dessus des rôles à protéger.

## Sauvegardes

Les admins du bot (ou les membres avec « Gérer le serveur ») sauvegardent la structure du serveur avec `/backup`.

- `/backup create` crée une sauvegarde tout de suite ; `/backup list` les liste ; `/backup info id:<n>` montre ce qu'une sauvegarde contient.
- `/backup load id:<n>` (propriétaire du serveur uniquement) recharge une sauvegarde après confirmation par un bouton (valable 60 s). Le résultat est envoyé en MP au propriétaire, car le salon de la commande est supprimé pendant le chargement.
- `/backup delete id:<n>` et `/backup schedule hours:<0-168>` (propriétaire uniquement) suppriment une sauvegarde ou règlent la sauvegarde automatique (0 = désactivée, par défaut). `/backup schedule hours:24` est conseillé.

Sauvegardé : les paramètres du serveur (nom, icône, niveau de vérification, notifications par défaut, filtre de contenu, délai et salon AFK, salon système), les rôles (permissions, couleurs, ordre), les catégories et salons (permissions comprises), les emojis et les stickers. Les messages et les membres ne sont pas sauvegardés.

Le bot garde les 30 dernières sauvegardes de chaque serveur, manuelles et automatiques confondues : la 31e supprime la plus ancienne. Les images (icône, emojis, stickers) sont enregistrées dans `data/backups/<id du serveur>/` ; celles qu'aucune sauvegarde n'utilise plus sont effacées.

`/backup load` exige que le bot ait la permission « Administrateur » (sinon la commande est refusée) : un chargement supprime et recrée des salons et des rôles, et le rôle du bot doit être le plus haut possible.

## Vocal

Les membres avec « Gérer le serveur » (ou les admins du bot) créent des salons vocaux temporaires avec `/voice hub` et des compteurs avec `/counter`.

- `/voice hub create category:<catégorie>` crée un hub (10 par serveur) ; `/voice hub delete channel:<salon>` le supprime. Un membre qui rejoint un hub reçoit son propre salon vocal dans la catégorie du hub, et y est déplacé. Il ne peut avoir qu'un salon à la fois, et une création n'est possible que toutes les 10 s.
- Le créateur gère son salon avec `/voice rename`, `limit`, `lock`, `unlock`, `invite`, `kick` (réservé aux modérateurs ; le membre est seulement sorti du salon vocal, jamais expulsé du serveur) et `transfer`. Ces commandes s'appliquent au salon dans lequel il se trouve.
- Le salon est supprimé dès que plus personne n'y est, y compris au redémarrage du bot.
- `/counter create type:<members|humans|bots|voice|boosts> [category]` crée un salon vocal verrouillé qui affiche un nombre (membres, humains, bots, membres en vocal, boosts), à raison de 10 compteurs par serveur ; `/counter delete channel:<salon>` le supprime. Les compteurs sont mis à jour toutes les 10 minutes.

Le bot a besoin des permissions « Gérer les salons », « Gérer les rôles » et « Déplacer des membres ». Pour `humans` et `bots`, il utilise l'intent « Server Members » (déjà requis).

## Réponses automatiques

Les membres avec « Gérer le serveur » (ou les admins du bot) gèrent les réponses automatiques avec `/autoresponse`.

- `/autoresponse add trigger:<texte> mode:<contains|exact|starts-with> [response:<texte>] [reaction:<emoji>]` : il faut donner soit `response`, soit `reaction`. La comparaison ignore la casse et les espaces au début et à la fin. `{user}` et `{server}` fonctionnent dans la réponse.
- `/autoresponse list` et `/autoresponse remove id:<numéro>`.
- 50 réponses par serveur ; seule la première qui correspond (plus petit numéro) s'applique. Les bots et les webhooks ne déclenchent rien.

## Automatisations

`/automation` (même accès) relie un déclencheur à des conditions et des actions. Une automatisation est **créée désactivée** : on lui ajoute des conditions et des actions, puis on l'active avec `/automation enable`. Maximum 25 par serveur, 3 conditions et 3 actions chacune ; le nom (1 à 50 caractères) est unique sans tenir compte de la casse.

- **Déclencheurs** : `message`, `reaction`, `role-added` (rôle obligatoire), `role-removed` (rôle obligatoire), `voice-join`, `voice-leave`, `member-join`.
- **Conditions** : `channel`, `has-role`, `lacks-role`, `contains` (texte), `emoji`.
- **Actions** : `send` (message dans un salon), `dm` (message privé au membre), `add-role`, `remove-role`, `react`, `delete`, `timeout` (60 s à 28 jours, avec un cas de modération).
- **Combinaisons refusées** : `contains` seulement avec `message` ; `emoji` seulement avec `reaction` ; `channel` seulement avec `message`, `reaction`, `voice-join` et `voice-leave` ; `react` seulement avec `message` et `reaction` ; `delete` seulement avec `message`. Les rôles ajoutés ou retirés suivent les mêmes règles que les panneaux de rôles.
- Commandes : `/automation create|condition|action|list|enable|disable|delete`.

Exemple : donner le rôle Membre à qui réagit avec ✅ dans #règlement, et lui envoyer un MP.

```
/automation create name:Règlement trigger:reaction
/automation condition name:Règlement type:channel channel:#règlement
/automation condition name:Règlement type:emoji emoji:✅
/automation action name:Règlement type:add-role role:@Membre
/automation action name:Règlement type:dm text:Bienvenue {user} sur {server} !
/automation enable name:Règlement
```

- `{user}` et `{server}` fonctionnent aussi dans les textes des actions `send` et `dm`.
- Les bots et les webhooks ne déclenchent jamais une automatisation.
- Le staff (propriétaire, administrateurs, rôles modérateur/admin du bot) n'est jamais mis en timeout par une automatisation.

Permissions du bot selon les actions utilisées : « Gérer les rôles », « Exclure temporairement des membres » (Modérer les membres), « Gérer les messages » (`delete`), « Ajouter des réactions » et « Voir l'historique des messages » (`react` et réponses automatiques par réaction), « Envoyer des messages ».

## Statistiques

Le bot compte, jour par jour : les arrivées et les départs (bots compris), les messages (sans les bots, les webhooks ni les messages système) et les minutes passées en vocal (chaque minute, chaque membre non bot dans un salon vocal, sauf le salon AFK). Les données sont gardées 1 an, puis supprimées.

- `/stats server [period:<7d|30d|90d>]` : une image avec 4 graphiques (arrivées, départs, messages, minutes en vocal), visible par tout le monde. Un appel toutes les 10 s par membre.
- `/stats member [member:] [period:<7d|30d|90d>]` : le nombre de messages et le temps en vocal d'un membre (par défaut, toi), visibles par toi seul.
- La période par défaut est `7d` et comprend aujourd'hui. Les jours sont en heure UTC.
- Accessible à tout le monde, sans permission particulière.

## Mini-jeux

Des jeux à jouer dans un salon, avec la commande `/game`. Accessible à tout le monde, sans permission particulière, uniquement sur un serveur.

- `/game tictactoe opponent:<membre>`, `/game connect4 opponent:<membre>` et `/game rps opponent:<membre>` : défie quelqu'un au morpion, au puissance 4 ou à pierre-feuille-ciseaux. L'adversaire accepte ou refuse avec un bouton ; on ne peut défier ni soi-même ni un bot.
- `/game hangman` : un pendu en solo. Les lettres se choisissent dans deux menus (A–M et N–Z), avec 6 erreurs permises.
- `/game guess` : devine un nombre de 1 à 100 en 7 essais. Le bouton `Guess` ouvre une fenêtre de saisie et le bot répond « higher » ou « lower ».
- Seuls les joueurs de la partie peuvent cliquer ; chacun joue à son tour (sauf à pierre-feuille-ciseaux, où les choix sont secrets).
- Une partie sans action pendant 2 minutes est annulée : le message perd ses boutons.
- Une seule partie à la fois par personne : tant qu'on est dans une partie ou un défi en cours, on ne peut ni en lancer ni en accepter une autre.

## Limites connues

- Un giveaway dure entre 1 minute et 60 jours.
- Les conditions (rôle, niveau) sont revérifiées au tirage : un participant qui ne les remplit plus (ou qui a quitté le serveur) ne peut pas gagner.
- Si le bot est éteint à l'heure de fin, le tirage a lieu au redémarrage.
- Supprimer le message d'un giveaway l'annule.
- Un message de giveaway supprimé pendant que le bot est éteint n'annule pas le giveaway : le résultat est alors publié dans le salon.
- Si Discord est indisponible à l'heure de fin, la fin est retentée toutes les 5 minutes.
- Les URL d'arrière-plan (`/welcome background`, `/goodbye background`) sont téléchargées par le bot : n'ajoute que des URL de confiance, et n'expose pas le bot à des serveurs dont les administrateurs ne sont pas fiables.
- Les images utilisent les polices du système : sur un hôte Linux, installe des polices (par exemple `fonts-dejavu`) sinon le texte peut ne pas s'afficher.
- Le bot a besoin de la permission « Gérer les rôles », et son rôle doit être placé au-dessus des rôles qu'il distribue.
- Un admin du bot ne peut mettre sur un panneau, une réaction, en rôle automatique (`/welcome autorole`) ou en récompense de niveau (`/levels reward add`) que des rôles dont il possède déjà toutes les permissions (sauf le propriétaire du serveur et les administrateurs).
- Un rôle de couleur ne s'affiche que s'il est le rôle coloré le plus haut du membre.
- Seul le premier boost d'un membre est remercié : un boost supplémentaire d'un membre qui booste déjà n'est pas détecté.
- Le délai de 60 s entre deux gains d'XP est remis à zéro au redémarrage du bot.
- Une nouvelle récompense est donnée aux membres déjà au-dessus de ce niveau seulement à leur prochain passage de niveau (ou après un `/xp give`).
- `/xp reset` sans membre ne retire pas les rôles de récompense déjà donnés.
- La transcription d'un ticket garde les 2000 derniers messages.
- Les pièces jointes d'une transcription sont des liens vers Discord : elles disparaissent si le message est supprimé.
- Un ticket dont la catégorie est supprimée reste ouvert, et seul le staff du bot (modérateurs et admins) peut s'en occuper.
- Si le bot n'a plus la permission « Gérer les salons », un ticket fermé reste en place et bloque son auteur jusqu'au prochain redémarrage ou à la suppression manuelle du salon.
- Si le bot plante pendant les 10 s de fermeture d'un ticket, la transcription peut être perdue (le salon est quand même supprimé au redémarrage).
- Modifier les rôles staff d'une catégorie ne change pas l'accès aux tickets déjà ouverts.
- Un membre doit attendre 60 s entre la fermeture d'un ticket et l'ouverture du suivant.
- Une question de candidature fait 45 caractères au maximum (limite des formulaires Discord).
- Le panneau d'une candidature supprimée reste affiché : son bouton répond que la candidature n'existe plus.
- Un membre refusé peut repostuler tout de suite.
- Supprimer une candidature (`/application delete`) supprime aussi les candidatures en attente, sans prévenir les candidats.
- Le suivi spam/répétition est en mémoire : il est remis à zéro au redémarrage du bot.
- Pour un spam, seul le message déclencheur est supprimé, pas toute la rafale.
- Un message supprimé par l'AutoMod apparaît aussi dans les logs de messages supprimés.
- L'XP des niveaux reste gagnée pour un message supprimé par l'AutoMod.
- Pour les mots interdits, la mise en forme Markdown (`a**ss**`) contourne le filtre.
- Le staff exempté = propriétaire, administrateurs et rôles modérateur/admin du bot (pas les permissions natives seules).
- Les mots interdits ne détectent pas les variantes (l33t, lettres espacées).
- Le mode raid et les compteurs anti-nuke sont en mémoire : ils sont remis à zéro au redémarrage du bot.
- Un ban fait avec `/ban` du bot compte pour le bot, pas pour le modérateur : il n'entre donc pas dans l'anti-nuke.
- L'anti-nuke ne peut pas retirer un rôle placé au-dessus de celui du bot.
- Sans la permission « Voir les logs du serveur », l'anti-nuke et le blocage des bots ne font rien, sans aucun message.
- Un modérateur qui bannit plus de 5 personnes en une minute (par exemple en nettoyant un raid) perd ses rôles, sauf s'il est dans la liste de confiance (`/protection trust add`).
- Les limites de l'anti-nuke sont comptées par type d'action et par minute ; les expulsions et le « prune » ne sont pas comptés.
- Un compte trop jeune reçoit quand même le message de bienvenue avant d'être expulsé.
- Les messages de bienvenue et les rôles automatiques sont bloqués pendant un raid, sauf pour les 11 arrivées qui le déclenchent ; sur un serveur avec vérification des membres (« screening »), un arrivant qui termine la vérification reçoit quand même les rôles automatiques.
- Si certains rôles de l'auteur sont au-dessus du bot, l'anti-nuke retire les autres et l'alerte signale les rôles restants.
- Ce qui a été supprimé avant la réaction de l'anti-nuke n'est pas restauré automatiquement : `/backup load` peut reconstruire le serveur depuis une sauvegarde.
- Le chargement d'une sauvegarde **remplace** les salons et les rôles : il ne fusionne pas.
- Après un chargement, les réglages des autres modules qui visaient un salon ou un rôle supprimé (salon des sanctions, bienvenue, tickets, rôles automatiques…) sont à refaire.
- Les rôles au-dessus de celui du bot et les rôles gérés ne sont ni supprimés ni recréés.
- Les membres ne récupèrent pas leurs rôles après un chargement.
- Un gros serveur peut prendre plusieurs minutes à recharger (limites de Discord).
- Si le bot redémarre pendant un chargement, le serveur reste à moitié reconstruit.
- Les fils de discussion, les messages, les webhooks et les invitations ne sont pas sauvegardés.
- La sauvegarde automatique saute son tour si une autre sauvegarde ou un chargement est en cours.
- Une première sauvegarde automatique avec beaucoup d'images peut dépasser les 60 s du planificateur : elle se termine quand même, mais si le bot redémarre à ce moment, les sauvegardes automatiques s'arrêtent et sont à réactiver avec `/backup schedule`.
- Les salons « règles » et « mises à jour de la communauté » ne peuvent pas être supprimés par le bot : après un chargement, ils sont en double.
- Les emojis et stickers existants qui portent le même nom sont conservés, pas remplacés.
- Les images sont dans un dossier `backups/` à côté du fichier de base de données (`DATABASE_PATH`, `data/` par défaut).
- Un admin peut faire une sauvegarde manuelle toutes les 10 minutes ; avec la rotation de 30 sauvegardes, 5 heures de sauvegardes manuelles repoussent les anciennes.
- Si le propriétaire quitte son salon vocal temporaire, il en reste propriétaire : les autres ne peuvent pas le gérer tant qu'il n'a pas fait `/voice transfer`.
- Discord autorise 2 renommages par 10 minutes et par salon. Un renommage qui échoue compte quand même dans ces 2.
- Un bot resté seul dans un salon temporaire ne le garde pas en vie : le salon est supprimé.
- `/voice lock` bloque @everyone, mais un rôle que la catégorie autorise à se connecter peut toujours rejoindre le salon.
- Le limiteur de renommage et le délai entre deux créations de salon sont remis à zéro au redémarrage du bot.
- Un compteur peut avoir jusqu'à 10 minutes de retard.
- Le module journaux publie la création et la suppression de chaque salon temporaire.
- Les réponses automatiques ont un délai de 10 s par salon, et une automatisation de 5 s par automatisation et par membre ; ces délais sont remis à zéro au redémarrage du bot.
- Pas d'éditeur par menus successifs : tout se fait par commandes à options (l'éditeur visuel viendra avec le dashboard).
- Un rôle ou un salon supprimé fait échouer l'action en silence (log seulement) ; les autres actions continuent.
- Les conditions et les actions ne se modifient pas : il faut supprimer l'automatisation et la recréer.
- Une réaction sur un très vieux message déclenche quand même l'automatisation.
- Un message supprimé par AutoMod peut quand même recevoir une réponse automatique ou déclencher une automatisation.
- Un timeout venant d'une automatisation crée un cas de modération, mais n'envoie ni entrée dans le salon des sanctions ni MP.
- Les jours des statistiques suivent l'UTC, pas l'heure française : un message envoyé à 0 h 30 en France compte pour la veille.
- Rien n'est compté avant l'installation du bot, ni pendant qu'il est éteint.
- Les minutes en vocal sont relevées une fois par minute : ce n'est pas précis à la seconde, et un passage de moins d'une minute peut ne pas compter.
- Les minutes en vocal comptent aussi les membres seuls ou en sourdine, contrairement à l'XP vocale.
- Les départs incluent les expulsions et les bannissements.
- Les parties de mini-jeux sont gardées en mémoire : un redémarrage du bot les perd, et leurs boutons ne répondent plus.
- Une personne ne peut être que dans une partie à la fois, même sur deux serveurs différents.

## Dépannage

- Le bot s'arrête au démarrage en citant une variable : elle manque dans `.env` (par exemple `DISCORD_TOKEN`).
- `Used disallowed intents` : les intents **Server Members** et **Message Content** ne sont pas activés dans le portail (étape 1).
- Les commandes n'apparaissent pas : relance `npm run deploy` et vérifie `CLIENT_ID` et `DEV_GUILD_ID`.
