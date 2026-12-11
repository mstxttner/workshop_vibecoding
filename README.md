<img src="assets/icon.svg" width="64" height="64" alt="">

# Loup Garou

Jeu navigateur pour quatre amis (un loup-garou, trois villageois) sur une petite place de village en 3D, pensé pour être joué en vocal sur Discord.

## Lancer le jeu

Prérequis : **Node.js 22.22.2** ou plus récent, **Git**, et **Python 3** (pour les tests des hooks lancés par `npm test`).

```bash
npm install
npm run dev
```

Ouvrir ensuite l'adresse affichée par Vite (par défaut `http://localhost:5173`) dans quatre onglets.

Lancer la vérification complète (types TypeScript + tests automatisés) :

```bash
npm test
```

## Plateformes et navigateurs supportés

- **Ordinateurs** (Windows, macOS, Linux) : Chrome, Firefox, Edge, et Safari sur macOS.
- **Téléphones en tactile** : Safari sur iOS, Chrome sur Android.
- **Développement et tests** : Windows, macOS et Linux (`npm test` exécuté en CI sur les trois systèmes).

## Jouer à distance (tunnel)

Pour inviter les trois autres joueurs sur plusieurs appareils sans rien déployer :

1. Démarrer le jeu en local avec `npm run dev` et noter le port affiché par Vite (par exemple `5173`).
2. Dans un second terminal, ouvrir un tunnel temporaire gratuit vers ce port avec [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) (l'hôte `.trycloudflare.com` est déjà autorisé dans la configuration Vite) :

```bash
cloudflared tunnel --url http://localhost:<port>
```

3. Partager l'URL temporaire `https://...trycloudflare.com` aux autres joueurs (téléphone ou ordinateur), puis fermer le tunnel à la fin de la partie.
