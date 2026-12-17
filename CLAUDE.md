# Life Hub

Application personnelle qui centralise toute ma vie : amis, famille, animaux, logement, argent, santé, envies, sorties et voyages.

Feuille de route complète (étapes 1 à 14) : [docs/roadmap.md](docs/roadmap.md). Elle sert de référence uniquement : on ne code que l'étape demandée dans la session en cours.

## Contexte

- Appli strictement personnelle : un seul utilisateur. Pas d'inscription, pas de multi-utilisateurs, pas de partage.
- L'utilisatrice est développeuse frontend : expliquer brièvement les choix d'architecture, pas les bases.
- On avance module par module, une étape à la fois : ne coder QUE ce que l'étape demande, ne pas préparer les étapes suivantes à l'avance.

## Stack : PWA (pas d'appli native)

Life Hub est un **site web installable (PWA)**, hébergé sur Vercel et ajouté à l'écran d'accueil de l'iPhone. Il n'y aura jamais de build natif : pas d'App Store, pas d'EAS, pas de module Expo natif uniquement.

- Expo (SDK 58) + React Native Web + TypeScript strict, Expo Router (routes dans `src/app/`, sortie web « single », SPA).
- Données locales : expo-sqlite (WebAssembly, stockage OPFS du navigateur) + Drizzle ORM via `drizzle-orm/sqlite-proxy`, migrations versionnées.
- Sauvegarde/synchro (plus tard) : Supabase auto-hébergé, uniquement comme stockage de blobs chiffrés.
- Verrou : Face ID / Touch ID via **WebAuthn** (passkey de plateforme, sans serveur), réglages dans localStorage. C'est une porte d'accès, pas un chiffrement.
- Hors ligne : service worker maison (`public/sw.js`).
- Hébergement : Vercel (`vercel.json` : build `expo export`, sortie `dist`, réécriture SPA, en-têtes).

### Contraintes web à respecter

- **Pas d'appel SQLite synchrone** : uniquement l'API async (les appels sync exigent SharedArrayBuffer). Pas de `openDatabaseSync`, ni `useLiveQuery`, ni du migrateur Drizzle pour Expo.
- **WebAuthn exige un tap** sur Safari : jamais d'appel Face ID automatique, toujours depuis un handler de geste.
- **Notifications** : une PWA iOS ne peut pas programmer de notifications locales. Seul le Web Push (iOS 16.4+, appli ajoutée à l'écran d'accueil) existe, et il faut un serveur pour l'envoyer. À trancher avant l'étape 2 (rappels).
- **Stockage** : Safari peut purger les données d'un site peu utilisé ; l'appli installée sur l'écran d'accueil en est exemptée, et on demande `navigator.storage.persist()`. La sauvegarde chiffrée (étape 6) reste indispensable.
- Icônes : `<Icon name="<Material Symbol>" />` (src/core/ui/Icon.tsx).
- Mise en page : barre latérale au-delà de 768 px (`useLayout().isWide`), barre d'onglets en bas en dessous (avec la marge de la barre d'accueil iPhone), contenu centré avec une largeur max. Texte des champs ≥ 16 px (sinon iOS zoome).

## Dépendances : npm public uniquement

- Les paquets viennent **uniquement de https://registry.npmjs.org** (jamais de l'Artifactory Thales configuré dans le `~/.npmrc` global). Le `.npmrc` du projet force ce registre (y compris sur Vercel) : ne pas le supprimer. Lancer `npx` depuis le dossier du projet.
- Après une installation, vérifier : `grep -c artifactory package-lock.json` doit renvoyer 0.
- Installer avec `npx expo install <paquet>` (versions compatibles avec le SDK). Sous Git Bash, `-- --dev` ne passe pas : déplacer ensuite le paquet dans `devDependencies` si besoin.

## Commandes

- `npm start` puis `w` : dev dans le navigateur (le service worker est désactivé sur localhost).
- `npx expo export --platform web` : build de prod dans `dist/` (ce que fait Vercel).
- `npm run typecheck`, `npm run lint`, `npm run format`.
- `npm run db:generate` : génère une migration Drizzle après une modification de `src/core/db/schema.ts`.

## Organisation

- `public/` : `index.html` (meta iOS/PWA, enregistrement du service worker), `manifest.webmanifest`, `sw.js`, icônes.
- `src/core/ui` : tokens de thème, composants de base, `Icon`, `useLayout`. `src/core/navigation/tabs.ts` : définition des onglets.
- `src/core/db` : ouverture async (`openDb`), exécuteur de migrations maison (`migrator.ts`, table `_migrations`), `DbProvider` + `useDatabase()`.
- `src/core/security` : verrou WebAuthn (`webauthn.ts`, `LockProvider`, `useLock`).
- Migrations SQL générées par drizzle-kit dans `drizzle/`, importées comme chaînes via `babel-plugin-inline-import`.
- Voir aussi [AGENTS.md](AGENTS.md) (consignes Expo génériques ; les parties natives / EAS ne s'appliquent pas ici).

## Principes

1. **Local-first** : l'appli fonctionne entièrement hors ligne. Le serveur n'est qu'une sauvegarde.
2. **Vie privée** : aucune analytics, aucun SDK tiers qui envoie des données, aucun log contenant des données perso.
3. **Chiffrement** : les données sensibles (santé, argent, adresses, numéros) sont chiffrées côté client avant de quitter l’appareil.
4. **Modèle commun** : tous les modules réutilisent les mêmes entités de base (Personne, Lieu, Événement/Rappel, Document, Tag). Un module n'invente pas sa propre table de dates ou de rappels.
5. **Architecture par modules** : `src/modules/<nom>/` (écrans, composants, requêtes, types). Le cœur partagé est dans `src/core/`.
6. **UI** : sobre, dense, rapide. Mode clair et sombre. Moins d'écrans, plus d'infos par écran.
7. **Qualité** : tests unitaires sur la logique (dates, rappels, calculs, chiffrement). Pas de tests UI pour l'instant.

## Façon de travailler

- Avant de coder une étape : donner un plan court (fichiers créés/modifiés, tables touchées) et attendre le OK.
- À la fin de l'étape : lister ce qui est fait, comment le tester, et ce qui reste éventuellement à faire.
- Ordre des étapes : 1 à 6 obligatoires et dans l'ordre ; 7 à 13 dans n'importe quel ordre (10 et 11 exigent que l'étape 6 soit faite).
