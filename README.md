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

Pour arrêter le bot, fais Ctrl+C : il termine la tâche planifiée en cours (5 s au plus), se déconnecte de Discord et ferme la base, puis s'arrête (10 s au plus). Sur Windows, cet arrêt propre n'est garanti qu'avec `npm start` : `npm run dev` coupe souvent le bot net, ce qui est sans danger pour la base.

## 6. Tests

```
npm test
```

## Rôles et couleurs

- `/roles panel create|add|remove` : panneaux de rôles avec boutons ou menu (modes normal, unique ou ajout seul).
- `/roles reaction add|remove` : donne un rôle quand on réagit à un message avec un émoji.
- `/color pick` : chacun choisit sa couleur de pseudo dans la palette du serveur.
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

Qui est staff : les membres qui ont un des rôles staff de la catégorie du ticket, plus les modérateurs et admins du bot (rôles `/config`, Administrateur, propriétaire du serveur).

Dans un ticket : le bouton « Claim » prend le ticket en charge (staff), « Close » demande une confirmation (auteur ou staff). `/ticket add|remove|rename|close` fait de même au clavier (ajout et retrait de membres, renommage, fermeture). À la fermeture, la transcription est envoyée dans le salon des transcriptions et en message privé à l'auteur, puis le salon est supprimé 10 secondes après.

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

## Dépannage

- Le bot s'arrête au démarrage en citant une variable : elle manque dans `.env` (par exemple `DISCORD_TOKEN`).
- `Used disallowed intents` : les intents **Server Members** et **Message Content** ne sont pas activés dans le portail (étape 1).
- Les commandes n'apparaissent pas : relance `npm run deploy` et vérifie `CLIENT_ID` et `DEV_GUILD_ID`.
