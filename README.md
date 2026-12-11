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

Quand tout va bien, la console affiche `Connecté en tant que <nom du bot>`.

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

## Limites connues

- Les URL d'arrière-plan (`/welcome background`, `/goodbye background`) sont téléchargées par le bot : n'ajoute que des URL de confiance, et n'expose pas le bot à des serveurs dont les administrateurs ne sont pas fiables.
- Les images utilisent les polices du système : sur un hôte Linux, installe des polices (par exemple `fonts-dejavu`) sinon le texte peut ne pas s'afficher.
- Le bot a besoin de la permission « Gérer les rôles », et son rôle doit être placé au-dessus des rôles qu'il distribue.
- Un admin du bot ne peut mettre sur un panneau, une réaction, en rôle automatique (`/welcome autorole`) ou en récompense de niveau (`/levels reward add`) que des rôles dont il possède déjà toutes les permissions (sauf le propriétaire du serveur et les administrateurs).
- Un rôle de couleur ne s'affiche que s'il est le rôle coloré le plus haut du membre.
- Seul le premier boost d'un membre est remercié : un boost supplémentaire d'un membre qui booste déjà n'est pas détecté.
- Le délai de 60 s entre deux gains d'XP est remis à zéro au redémarrage du bot.
- Une nouvelle récompense est donnée aux membres déjà au-dessus de ce niveau seulement à leur prochain passage de niveau (ou après un `/xp give`).
- `/xp reset` sans membre ne retire pas les rôles de récompense déjà donnés.

## Dépannage

- Le bot s'arrête au démarrage en citant une variable : elle manque dans `.env` (par exemple `DISCORD_TOKEN`).
- `Used disallowed intents` : les intents **Server Members** et **Message Content** ne sont pas activés dans le portail (étape 1).
- Les commandes n'apparaissent pas : relance `npm run deploy` et vérifie `CLIENT_ID` et `DEV_GUILD_ID`.
