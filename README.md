# Tamdle

Jeu quotidien mobile-first inspiré de **Subwaydle** et **Wordle**, basé sur le réseau de transports de Montpellier (tramways **T1 à T5** et grandes lignes de bus / **BusTram A**).

## Fonctionnalités
- **Deux modes quotidiens** : **Mode Tram** (`T1`–`T5`) et **Mode Montpelliérain** (`Tram + Bus & BusTram A`).
- **Validation des correspondances réelles** : chaque essai `[Ligne 1] → [Pôle 1] → [Ligne 2] → [Pôle 2] → [Ligne 3]` est vérifié contre les arrêts GTFS officiels avant de consommer un essai.
- **Programmation 6 mois anti-répétition (`schedule.json`)** : 183 jours de parcours uniques et équilibrés (0 doublon, 0 pôle répété J/J+1) gérés via le back-office éditorial dédié.
- **Mode sombre**, **Règles illustrées**, **FAQ**, **Plan des 30 pôles**, **Série (streak)**, **Partage emojis** et **Bannière RGPD**.

## Scripts
```bash
npm start                  # Lance le serveur local (http://127.0.0.1:4173)
npm test                   # Exécute la suite de tests unitaires
npm run generate:schedule  # Régénère 6 mois de parcours dans schedule.json
```

## Publicité Google Ads (AdSense)
Pour activer la bannière Google Ads (chargée uniquement après consentement RGPD), éditez `js/ads-config.js` :
1. Renseignez votre `clientId` (`ca-pub-...`) et votre `slotId`.
2. Passez `enabled: true` puis poussez sur GitHub.

## Données & Indépendance
**Tamdle** est un projet développé par [Destination Montpellier](https://destinationmontpellier.fr) (`destinationmontpellier.fr`), non affilié à la TaM (Transports de l'agglomération de Montpellier).
Les données des arrêts, lignes et couleurs proviennent de l'Open Data de Montpellier Méditerranée Métropole ([data.montpellier3m.fr](https://data.montpellier3m.fr)) via [akkim-djenadi/tram-montpellier-pwa](https://github.com/akkim-djenadi/tram-montpellier-pwa).

Contact : `destination.montpellier@gmail.com`
