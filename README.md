<img src="assets/icon.svg" width="64" height="64" alt="">

# Loup Garou

Jeu navigateur pour quatre amis (un loup-garou, trois villageois) sur une petite place de village en 3D, pensé pour être joué en vocal sur Discord.

## Lancer le jeu

Prérequis : **Node.js 22.22.2** ou plus récent (et Git).

```bash
npm install
npm run dev
```

Ouvrir ensuite l'adresse affichée par Vite (par défaut `http://localhost:5173`) dans quatre onglets ou sur plusieurs appareils.

Lancer la vérification complète (types TypeScript + tests automatisés) :

```bash
npm test
```

## Plateformes et navigateurs supportés

- **Ordinateurs** (Windows, macOS, Linux) : Chrome, Firefox, Safari, Edge.
- **Téléphones en tactile** : Safari sur iOS, Chrome sur Android.
- **Développement et tests** : Windows, macOS et Linux (`npm test` exécuté en CI sur les trois systèmes).

## Jouer à distance (tunnel)

Pour inviter les trois autres joueurs depuis leurs propres appareils sans rien déployer :

1. Démarrer le jeu en local avec `npm run dev`.
2. Dans un second terminal, ouvrir un tunnel temporaire gratuit avec [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) :

```bash
cloudflared tunnel --url http://localhost:5173
```

3. Partager l'URL temporaire `https://...trycloudflare.com` aux autres joueurs (téléphone ou ordinateur), puis fermer le tunnel à la fin de la partie.
