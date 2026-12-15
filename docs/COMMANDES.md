# Commandes du bot

Ce fichier liste les 39 commandes slash du bot, plus 1 commande de clic droit.

Comment lire le tableau :
- **Les options** sont écrites `option` ; une option suivie de `?` est facultative.
- **Les choix possibles** sont donnés entre parenthèses, séparés par `|`.
- **Les réponses du bot** sont en anglais.

## Qui peut utiliser quoi

Le propriétaire du serveur et les membres qui ont la permission **Administrateur** peuvent tout utiliser.

| Niveau | Qui |
|---|---|
| **Tous** | Tout le monde |
| **Modérateur** | Les rôles modérateur ou admin définis avec `/config`, ou les membres qui ont la permission Discord liée à la commande (par exemple « Exclure temporairement » pour `/timeout`) |
| **Admin** | Les rôles admin définis avec `/config`, ou les membres qui ont la permission Discord liée (« Bannir », « Expulser » ou « Gérer le serveur ») |
| **Gestion** | Seulement le propriétaire, la permission Administrateur ou « Gérer le serveur » |
| **Propriétaire** | Seulement le propriétaire du serveur |

---

## Configuration — `/config` (Gestion)

| Commande | Ce que ça fait |
|---|---|
| `/config logs channel` | Choisit le salon des logs (messages supprimés ou modifiés, arrivées, départs…) |
| `/config modlogs channel` | Choisit le salon où sont postées les sanctions |
| `/config reports channel` | Choisit le salon qui reçoit les signalements |
| `/config modroles add\|remove role` | Ajoute ou retire un rôle modérateur du bot |
| `/config adminroles add\|remove role` | Ajoute ou retire un rôle admin du bot |
| `/config dm enable\|disable` | Active ou coupe le message privé envoyé au membre sanctionné |
| `/config view` | Affiche la configuration actuelle |

## Modération

Chaque sanction crée un cas numéroté. Il est impossible de sanctionner quelqu'un qui a un rôle égal ou supérieur au sien, ou le propriétaire.

| Commande | Accès | Ce que ça fait |
|---|---|---|
| `/ban member reason? delete_days?` | Admin | Bannit un membre, ou un utilisateur par son ID, et peut supprimer ses messages des 0 à 7 derniers jours |
| `/unban member reason?` | Admin | Débannit un utilisateur |
| `/kick member reason?` | Admin | Expulse un membre |
| `/timeout member duration reason?` | Modérateur | Rend un membre muet pour une durée (`10m`, `2h`, `1d`…) |
| `/untimeout member reason?` | Modérateur | Enlève ce mode muet |
| `/warn member reason` | Modérateur | Donne un avertissement |
| `/warnings member` | Modérateur | Liste les avertissements actifs d'un membre |
| `/unwarn case reason?` | Modérateur | Retire un avertissement par son numéro de cas |
| `/clear amount member?` | Modérateur | Supprime de 1 à 100 messages récents du salon, éventuellement d'un seul membre |

## Signalement (Modérateur)

| Commande | Ce que ça fait |
|---|---|
| `/report member reason` | Signale un membre aux modérateurs |
| Clic droit sur un message → **Applications** → **Report message** | Signale ce message aux modérateurs |

## Utilitaires (Tous)

| Commande | Ce que ça fait |
|---|---|
| `/user member?` | Infos sur un utilisateur (date de création, date d'arrivée, rôles…) |
| `/avatar member?` | Affiche l'avatar en grand |
| `/server` | Infos sur le serveur |
| `/ping` | Latence du bot |
| `/botinfo` | Infos sur le bot |

## Embeds — `/embed` (Admin)

| Commande | Ce que ça fait |
|---|---|
| `/embed create channel` | Ouvre un formulaire et poste un message mis en forme (embed) dans un salon |
| `/embed edit message_link` | Modifie un embed créé par le bot |
| `/embed button add message_link label response` | Ajoute à un message du bot un bouton qui répond un texte à celui qui clique |

## Bienvenue, départ, boost (Admin)

Les messages peuvent utiliser les variables `{user}`, `{username}`, `{server}` et `{count}`.

| Commande | Ce que ça fait |
|---|---|
| `/welcome channel channel?` | Salon de bienvenue (sans salon : désactive) |
| `/welcome message text` | Texte du message de bienvenue |
| `/welcome image enable\|disable` | Active ou coupe l'image de bienvenue |
| `/welcome background url?` | Fond de l'image (sans URL : fond par défaut) |
| `/welcome autorole add\|remove role` | Rôle donné automatiquement aux nouveaux |
| `/welcome dm message?` | Message privé envoyé aux nouveaux |
| `/welcome test` | Aperçu visible par toi seul |
| `/goodbye channel\|message\|image\|background\|test` | Pareil, pour les départs |
| `/boost channel\|message\|test` | Pareil, pour le remerciement des boosts |

## Rôles

| Commande | Accès | Ce que ça fait |
|---|---|---|
| `/roles panel create channel type(buttons\|menu) mode(normal\|unique\|add_only) title?` | Admin | Poste un panneau de rôles vide. `unique` : un seul rôle à la fois ; `add_only` : on ne peut pas retirer |
| `/roles panel add message_link role emoji? label?` | Admin | Ajoute un rôle au panneau |
| `/roles panel remove message_link role` | Admin | Retire un rôle du panneau |
| `/roles reaction add message_link emoji role` | Admin | Donne un rôle quand on réagit avec un emoji |
| `/roles reaction remove message_link emoji` | Admin | Arrête ce rôle par réaction |
| `/color pick` | Modérateur | Choisir la couleur de son pseudo dans la palette |
| `/color palette add name hex` | Admin | Ajoute une couleur à la palette |
| `/color palette remove name` | Admin | Retire une couleur |

## Niveaux et XP

On gagne de l'XP en écrivant et en restant en vocal.

| Commande | Accès | Ce que ça fait |
|---|---|---|
| `/levels reward add level role` | Admin | Donne un rôle à un niveau atteint |
| `/levels reward remove role` | Admin | Supprime une récompense |
| `/levels reward mode (stack\|replace)` | Admin | Garder tous les rôles gagnés, ou seulement le plus haut |
| `/levels exclude add\|remove channel? role?` | Admin | Salons ou rôles qui ne gagnent pas d'XP |
| `/levels multiplier set\|remove role value` | Admin | Multiplicateur d'XP pour un rôle |
| `/levels announce mode(same\|channel\|off) channel? message?` | Admin | Où annoncer les passages de niveau |
| `/levels settings` | Admin | Affiche les réglages |
| `/xp give\|remove member amount` | Admin | Donne ou retire de l'XP |
| `/xp reset member?` | Admin | Remet l'XP à zéro (un membre, ou tout le monde) |
| `/rank member?` | Tous | Carte de rang (image) |
| `/top page?` | Tous | Classement XP |

## Tickets

| Commande | Accès | Ce que ça fait |
|---|---|---|
| `/tickets panel create channel title?` | Admin | Poste le panneau avec un bouton pour ouvrir un ticket |
| `/tickets category add name staff_role …` | Admin | Ajoute une catégorie de ticket (jusqu'à 3 rôles staff, catégorie Discord, message d'accueil) |
| `/tickets category edit\|remove category …` | Admin | Modifie ou supprime une catégorie |
| `/tickets transcripts channel` | Admin | Salon qui reçoit la transcription HTML d'un ticket fermé |
| `/tickets settings` | Admin | Affiche les réglages |
| `/ticket add\|remove member` | Tous (dans un ticket) | Ajoute ou retire quelqu'un du ticket |
| `/ticket rename name` | Tous (dans un ticket) | Renomme le ticket |
| `/ticket close` | Tous (dans un ticket) | Ferme le ticket |

## Candidatures — `/application` (Admin)

| Commande | Ce que ça fait |
|---|---|
| `/application create name channel role?` | Crée une candidature : son salon de réception et le rôle donné si elle est acceptée |
| `/application edit application …` | La modifie (nom, salon, rôle donné, rôle retiré) |
| `/application question add\|remove application …` | Ajoute ou retire une question |
| `/application panel application channel description?` | Poste le bouton « Postuler » |
| `/application view\|list\|delete` | Voir, lister ou supprimer |

Le staff accepte ou refuse avec des boutons. Le candidat reçoit un message privé.

## Giveaways — `/giveaway` (Modérateur)

| Commande | Ce que ça fait |
|---|---|
| `/giveaway start prize duration winners? channel? required_role? required_level?` | Lance un giveaway avec un bouton pour participer |
| `/giveaway list` | Giveaways en cours |
| `/giveaway end id` | Termine maintenant |
| `/giveaway reroll id winners?` | Retire au sort de nouveaux gagnants |
| `/giveaway cancel id` | Annule |

## AutoMod — `/automod` (Admin)

Les filtres disponibles sont `words`, `invites`, `links`, `spam`, `mentions`, `caps` et `repeat`.

| Commande | Ce que ça fait |
|---|---|
| `/automod enable\|disable filter` | Active ou coupe un filtre |
| `/automod action filter action(delete\|warn\|timeout) duration?` | Ce que fait le filtre : supprimer le message, avertir ou rendre muet |
| `/automod exempt add\|remove role? channel?` | Rôles ou salons ignorés |
| `/automod words add\|remove\|list` | Mots interdits |
| `/automod links allow\|remove\|list` | Sites autorisés |
| `/automod view` | Affiche les réglages |

## Protection — `/protection`

| Commande | Accès | Ce que ça fait |
|---|---|---|
| `/protection antiraid enabled action?(timeout\|kick) min_account_age?` | Admin | Détecte les arrivées en masse et les comptes trop récents |
| `/protection antinuke enabled` | Propriétaire | Retire ses rôles à qui supprime ou bannit en masse, et alerte le propriétaire |
| `/protection botblock enabled` | Propriétaire | Expulse les bots ajoutés sans approbation |
| `/protection trust add\|remove member` | Propriétaire | Membres (ou bots) de confiance, ignorés par l'anti-nuke et le blocage des bots |
| `/protection view` | Admin | Affiche les réglages |

## Sauvegardes — `/backup`

| Commande | Accès | Ce que ça fait |
|---|---|---|
| `/backup create` | Admin | Sauvegarde la structure du serveur (rôles, salons, permissions, réglages), au plus 1 fois toutes les 10 min |
| `/backup list` | Admin | Liste les sauvegardes |
| `/backup info id` | Admin | Contenu d'une sauvegarde |
| `/backup load id` | Propriétaire | Reconstruit le serveur à partir d'une sauvegarde, après confirmation |
| `/backup delete id` | Propriétaire | Supprime une sauvegarde |
| `/backup schedule hours` | Propriétaire | Intervalle des sauvegardes automatiques |

## Vocal

| Commande | Accès | Ce que ça fait |
|---|---|---|
| `/voice hub create category` | Admin | Crée un salon « hub » : le rejoindre crée un salon vocal temporaire à toi |
| `/voice hub delete channel` | Admin | Supprime un hub |
| `/voice rename name` | Tous (propriétaire du salon temporaire) | Renomme ton salon |
| `/voice limit number` | Idem | Limite de places (0 = aucune) |
| `/voice lock` / `unlock` | Idem | Ferme ou rouvre le salon aux nouveaux |
| `/voice invite member` | Idem | Laisse entrer quelqu'un |
| `/voice kick member` | Modérateur (propriétaire du salon temporaire) | Fait sortir quelqu'un |
| `/voice transfer member` | Idem | Donne ton salon à quelqu'un d'autre |
| `/counter create type(members\|humans\|bots\|voice\|boosts) category?` | Admin | Crée un salon qui affiche un compteur, mis à jour toutes les 10 min |
| `/counter delete channel` | Admin | Supprime un compteur |

## Réponses automatiques — `/autoresponse` (Admin)

| Commande | Ce que ça fait |
|---|---|
| `/autoresponse add trigger mode(contains\|exact\|starts-with) response? reaction?` | Le bot répond ou réagit quand un message contient le texte, est exactement le texte, ou commence par lui |
| `/autoresponse list` | Liste les réponses automatiques |
| `/autoresponse remove id` | En supprime une |

## Automatisations — `/automation` (Admin)

Une automatisation dit « quand X arrive, si Y, alors faire Z ».

| Commande | Ce que ça fait |
|---|---|
| `/automation create name trigger role?` | Crée une automatisation, désactivée au départ. Déclencheurs : `message`, `reaction`, `role-added`, `role-removed`, `voice-join`, `voice-leave`, `member-join` |
| `/automation condition name type …` | Ajoute une condition (3 au plus) : `channel`, `has-role`, `lacks-role`, `contains`, `emoji` |
| `/automation action name type …` | Ajoute une action (3 au plus) : `send`, `dm`, `add-role`, `remove-role`, `react`, `delete`, `timeout` |
| `/automation list` | Liste les automatisations |
| `/automation enable\|disable\|delete name` | Active, désactive ou supprime |

## Statistiques — `/stats` (Tous)

| Commande | Ce que ça fait |
|---|---|
| `/stats server period?(7d\|30d\|90d)` | Image avec 4 graphiques : arrivées, départs, messages, minutes en vocal |
| `/stats member member? period?` | Messages et temps en vocal d'un membre (visible par toi seul) |

## Mini-jeux — `/game` (Tous)

Tous les jeux se jouent avec des boutons. Une partie est annulée après 2 minutes sans action, et chacun ne joue qu'une partie à la fois.

| Commande | Ce que ça fait |
|---|---|
| `/game tictactoe opponent` | Défie quelqu'un au morpion |
| `/game connect4 opponent` | Défie quelqu'un au puissance 4 |
| `/game rps opponent` | Défie quelqu'un à pierre-feuille-ciseaux |
| `/game hangman` | Pendu (mots anglais, 6 erreurs autorisées) |
| `/game guess` | Devine un nombre entre 1 et 100 en 7 essais |

## Ce qui marche sans commande

- **Logs :** messages supprimés ou modifiés, arrivées et départs, bans… dans le salon choisi avec `/config logs`.
- **XP :** gagnée automatiquement en écrivant et en vocal.
- **Statistiques :** comptées automatiquement chaque jour.
