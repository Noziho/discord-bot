# Faire tourner le bot 24 h/24 sur un serveur

Ce guide part d'un serveur Linux (Ubuntu 22.04 ou 24.04) vide, auquel tu te connectes en SSH.
Il suppose que tu as déjà créé l'application Discord et invité le bot (étapes 1 et 2 du [README](../README.md)).

Compte environ 30 minutes la première fois.

## 0. Choisir un serveur

Le bot est léger : 1 cœur et 1 Go de RAM suffisent pour quelques serveurs Discord.

- **Gratuit :** l'offre « Always Free » d'Oracle Cloud (une machine Ubuntu, processeur x86 ou ARM). Il faut une carte bancaire pour l'inscription, mais rien n'est débité tant que tu restes dans l'offre gratuite.
- **Payant, simple :** un petit VPS chez Hetzner, OVH, Scaleway… (environ 4 à 5 € par mois).
- **Chez toi :** un vieux PC ou un Raspberry Pi 4/5 sous Linux, allumé en permanence, marche aussi.

Choisis **Ubuntu** comme système. À la création, le fournisseur te donne une adresse IP et un moyen de te connecter (mot de passe ou clé SSH).

## 1. Se connecter au serveur

Depuis PowerShell sur ton PC :

```powershell
ssh ubuntu@ADRESSE_IP
```

Remplace `ubuntu` par le nom d'utilisateur donné par ton fournisseur (souvent `ubuntu` ou `root`) et `ADRESSE_IP` par l'IP du serveur.
Toutes les commandes suivantes se tapent **sur le serveur**, sauf mention contraire.

## 2. Installer Node.js 22 et Git

```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs git
node -v
```

`node -v` doit afficher `v22` ou plus.

## 3. Récupérer le code

```bash
cd ~
git clone https://github.com/Noziho/discord-bot.git discord-bot
cd discord-bot
npm ci
```

Si le dépôt est privé, GitHub te demandera de t'identifier : utilise un [jeton d'accès personnel](https://github.com/settings/tokens) à la place du mot de passe.

## 4. Créer le fichier `.env`

```bash
cp .env.example .env
nano .env
```

Remplis les mêmes valeurs que dans le `.env` de ton PC (`DISCORD_TOKEN`, `CLIENT_ID`, `DEV_GUILD_ID`…).
Dans nano : Ctrl+O puis Entrée pour enregistrer, Ctrl+X pour quitter.

Protège le fichier, il contient le token :

```bash
chmod 600 .env
```

## 5. Reprendre les données de ton PC (optionnel)

Si le bot tourne déjà sur ton PC et que tu veux garder la configuration (niveaux, tickets, panneaux de rôles, hubs vocaux…), copie le dossier `data`.

1. **Arrête le bot sur ton PC** (Ctrl+C), sinon la copie peut être incomplète.
2. **Sur ton PC**, dans PowerShell, depuis le dossier du bot :

```powershell
scp -r data ubuntu@ADRESSE_IP:~/discord-bot/
```

Sans cette étape, le bot démarre avec une base vide et tout est à reconfigurer.

## 6. Compiler et déployer les commandes

```bash
npm run build
npm run deploy
```

`npm run deploy` n'est à refaire que lorsque les commandes du bot changent.

## 7. Tester un lancement

```bash
npm start
```

Attends la ligne `Logged in as …`, vérifie dans Discord que le bot répond (par exemple `/ping`), puis arrête-le avec Ctrl+C.

> Ne fais jamais tourner le bot à deux endroits en même temps avec le même token (ton PC et le serveur) : chaque action serait faite deux fois.

## 8. Le lancer en permanence avec systemd

systemd est le gestionnaire de services d'Ubuntu : il démarre le bot au démarrage du serveur et le relance s'il plante.

Crée le service :

```bash
sudo nano /etc/systemd/system/discord-bot.service
```

Colle ce contenu, en remplaçant `ubuntu` par ton nom d'utilisateur (aux deux endroits) :

```ini
[Unit]
Description=Discord bot
After=network-online.target
Wants=network-online.target

[Service]
User=ubuntu
WorkingDirectory=/home/ubuntu/discord-bot
ExecStart=/usr/bin/node dist/index.js
Restart=always
RestartSec=10
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

Puis active-le et démarre-le :

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now discord-bot
sudo systemctl status discord-bot
```

Le statut doit indiquer `active (running)`. Tu peux maintenant fermer la connexion SSH : le bot continue de tourner.

## Commandes utiles au quotidien

| Pour… | Commande |
|---|---|
| Voir l'état du bot | `sudo systemctl status discord-bot` |
| Voir les logs en direct | `journalctl -u discord-bot -f` (Ctrl+C pour sortir) |
| Voir les 200 dernières lignes de logs | `journalctl -u discord-bot -n 200` |
| Redémarrer le bot | `sudo systemctl restart discord-bot` |
| Arrêter le bot | `sudo systemctl stop discord-bot` |

## Mettre à jour le bot

Après avoir poussé des changements sur GitHub :

```bash
cd ~/discord-bot
git pull
npm ci
npm run build
npm run deploy
sudo systemctl restart discord-bot
```

La base de données se met à jour toute seule au démarrage. `npm run deploy` ne sert que si les commandes ont changé, mais le relancer ne fait pas de mal.

## Sauvegarder les données

Tout l'état du bot est dans le dossier `~/discord-bot/data` (la base `bot.db` et les sauvegardes faites avec `/backup`).
Pour en garder une copie sur ton PC, arrête le bot sur le serveur (`sudo systemctl stop discord-bot`), puis **sur ton PC** :

```powershell
scp -r ubuntu@ADRESSE_IP:~/discord-bot/data ./data-serveur
```

Relance ensuite le bot avec `sudo systemctl start discord-bot`.

## Dépannage

- **`status` affiche `failed` ou le bot redémarre en boucle :** lis les logs avec `journalctl -u discord-bot -n 100`. Une variable manquante dans `.env` est citée par son nom.
- **`Cannot find module … dist/index.js` :** tu as oublié `npm run build`.
- **Erreur sur `better-sqlite3` ou `canvas` au démarrage :** le système est trop ancien ou exotique. Utilise Ubuntu 22.04 ou plus récent, puis relance `npm ci`.
- **Les commandes n'apparaissent pas :** relance `npm run deploy` et vérifie `CLIENT_ID` et `DEV_GUILD_ID` dans `.env`.
- **Le bot répond deux fois :** il tourne encore sur ton PC. Arrête-le là-bas.
