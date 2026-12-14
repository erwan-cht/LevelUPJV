# Hébergement des sites de SAE

Chaque équipe d'une SAE a son site en ligne, mis à jour à chaque push sur la branche `main` de son dépôt LevelUPJV :
`http://138.201.250.158/sae-<numéro de l'équipe>/` (pas de nom de domaine).

## Principe : le moins de place possible

- **Statique** (HTML, CSS, JS) : un dossier servi par nginx. Aucun programme qui tourne.
- **PHP** (dès qu'il y a un fichier `.php`) ou **Node.js** (`package.json` avec un script `start`) : un conteneur Docker par équipe,
  **256 Mo** et ½ processeur au plus, démarré à la première visite et **arrêté après 15 minutes sans visite**. Le code est monté
  en lecture seule ; les images `php:8.4-cli-alpine` et `node:24-alpine` sont partagées par tous les sites.
- **Base de données** : un fichier SQLite par équipe (`DATABASE_PATH`, conservé d'une mise en ligne à l'autre).
- Repère : un site PHP au repos ≈ 10 Mo de mémoire pendant qu'il tourne, 0 quand il dort.

## Fonctionnement

1. Push sur `main` → la plateforme (91.98.24.186) envoie le code (`git archive`) à l'**agent** de ce serveur (`/_agent/…`), en
   signant l'appel avec le secret partagé (HMAC, date, empreinte du corps : le secret ne circule jamais, un appel ne se rejoue pas).
2. L'agent détecte le type de site, installe les dépendances Node dans un conteneur jetable (768 Mo, 5 min au plus, `npm run build`
   s'il y a un script `build`), bascule sur la nouvelle version et démarre le conteneur. Le journal remonte dans LevelUPJV
   (onglet « Site » de l'équipe), ainsi que le journal du serveur (erreurs PHP, `console.log`).
3. nginx sert les sites statiques ; le reste passe par l'agent, qui réveille le conteneur si besoin et relaie la requête.

## Sécurité

- Conteneurs : utilisateur 1000 (jamais root), système en lecture seule, aucun privilège (`--cap-drop ALL`), 128 processus au plus,
  port ouvert seulement sur 127.0.0.1.
- Réseau dédié `levelup-sae` (pont `br-levelup`) : les sites ne se voient pas entre eux, et une règle pare-feu (posée par le service)
  leur interdit d'ouvrir une connexion vers ce serveur (bots, bases). Ils gardent l'accès à Internet (npm, API publiques).
- Liens symboliques refusés, fichiers cachés (`.env`, `.git`) jamais servis, code PHP jamais servi comme fichier.
- Tous les sites partagent la même adresse : l'agent range les cookies de chaque site sous `/sae-<n>/` (sessions PHP séparées).
  Sans nom de domaine, un script d'un site peut lire le `localStorage` d'un autre : à rappeler aux étudiants (pas de secret côté navigateur).
- `/_agent/` n'est accepté que depuis l'adresse de la plateforme (nginx) et avec une signature valide.

## Installation (une fois, en root sur 138.201.250.158)

```bash
scp -r hosting root@138.201.250.158:/root/levelup-hosting-src
ssh root@138.201.250.158 bash /root/levelup-hosting-src/install.sh
```

Le script installe ce qui manque (Docker, nginx, Node 22), télécharge les deux images, installe l'agent (`/opt/levelup-hosting`,
service `levelup-hosting`), la configuration nginx (`/etc/nginx/sites-available/sae-sites`, port 80) et crée le secret
(`/etc/levelup-hosting.env`). Il affiche à la fin les trois lignes à ajouter dans `back/.env` de la plateforme, puis
`pm2 restart levelupjv-api` sur le VPS de LevelUPJV :

```
HOSTING_AGENT_URL=http://138.201.250.158/_agent
HOSTING_PUBLIC_URL=http://138.201.250.158
HOSTING_SECRET=<le secret affiché>
```

- **Port 80 déjà pris** sur ce serveur : changer `listen` dans `nginx/sae-sites.conf` (par ex. 8081) et mettre le port dans les deux adresses.
- **Mise à jour de l'agent** : relancer les deux mêmes commandes (le secret est gardé).
- **Suivi** : `journalctl -u levelup-hosting -f` ; sites qui tournent : `docker ps --filter label=levelup-sae=1`.
- **Données** : `/srv/sae-hosting` (`www/` sites statiques, `sites/` code PHP/Node, `data/` bases SQLite, `meta/` type et version).

## Essai en local (Windows ou Linux, avec Docker)

```bash
HOSTING_ROOT=/tmp/sae-hosting HOSTING_SECRET=un-secret-de-24-caracteres-au-moins node hosting/agent/agent.mjs
# puis l'API avec HOSTING_AGENT_URL=http://localhost:3100/_agent HOSTING_PUBLIC_URL=http://localhost:3100 et le même secret
```

Sans nginx, l'agent sert aussi les sites statiques. Tests : `node --test hosting/agent/siteLogic.test.mjs`.
