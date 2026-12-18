# Life Hub

Application personnelle qui centralise toute ma vie : amis, famille, animaux, logement, argent, santé, envies, sorties et voyages.

Feuille de route complète (étapes 1 à 14) : [docs/roadmap.md](docs/roadmap.md). Elle sert de référence uniquement : on ne code que l'étape demandée dans la session en cours.

## Contexte

- Appli personnelle : chaque personne a son propre compte et ses propres données. Aucun lien entre comptes (pas d'amis, pas de partage).
- Compte : Supabase Auth (Google ou code à 6 chiffres par mail), connexion requise la première fois puis fonctionnement hors ligne. Chaque compte a son « espace » sur l'appareil (`src/core/auth/space.ts` : base SQLite, clé de chiffrement et préfixe localStorage dédiés ; le premier compte reprend les données existantes). Sans variables Supabase : « Mode local » sans compte.
- Mail de connexion = lien + code. Modèles Supabase « Magic Link » et « Confirm signup » : bouton vers `{{ .RedirectTo }}/?token_hash={{ .TokenHash }}&type=email` (validé par `verifyOtp`, marche dans n'importe quel navigateur) et code `{{ .Token }}` (seul moyen dans l'appli iPhone installée, car le lien ouvre Safari).
- L'utilisatrice est développeuse frontend : expliquer brièvement les choix d'architecture, pas les bases.
- On avance module par module, une étape à la fois : ne coder QUE ce que l'étape demande, ne pas préparer les étapes suivantes à l'avance.

## Stack : PWA (pas d'appli native)

Life Hub est un **site web installable (PWA)**, hébergé sur Vercel et ajouté à l'écran d'accueil de l'iPhone. Il n'y aura jamais de build natif : pas d'App Store, pas d'EAS, pas de module Expo natif uniquement.

- Expo (SDK 58) + React Native Web + TypeScript strict, Expo Router (routes dans `src/app/`, sortie web « single », SPA).
- Données locales : expo-sqlite (WebAssembly, stockage OPFS du navigateur) + Drizzle ORM via `drizzle-orm/sqlite-proxy`, migrations versionnées.
- Sauvegarde : fichiers `.lifehub` chiffrés dans le navigateur, envoyés dans Supabase Storage (bucket privé `backups`, un dossier par compte, RLS), ou exportés en fichier. Synchro incrémentale : pas encore.
- Verrou : Face ID / Touch ID via **WebAuthn** (passkey de plateforme, sans serveur), réglages dans localStorage. C'est une porte d'accès, pas un chiffrement.
- Hors ligne : service worker maison (`public/sw.js`).
- Hébergement : Vercel (`vercel.json` : build `expo export`, sortie `dist`, réécriture SPA, en-têtes).

### Contraintes web à respecter

- **Pas d'appel SQLite synchrone** : uniquement l'API async (les appels sync exigent SharedArrayBuffer). Pas de `openDatabaseSync`, ni `useLiveQuery`, ni du migrateur Drizzle pour Expo.
- **WebAuthn exige un tap** sur Safari : jamais d'appel Face ID automatique, toujours depuis un handler de geste.
- **Notifications** : voir la section « Notifications » ci-dessous (Web Push, 2 créneaux par jour).
- **Stockage** : Safari peut purger les données d'un site peu utilisé ; l'appli installée sur l'écran d'accueil en est exemptée, et on demande `navigator.storage.persist()`. La sauvegarde chiffrée (étape 6) reste indispensable.
- Icônes : `<Icon name="<Material Symbol>" />` (src/core/ui/Icon.tsx).
- Thème « Carnet » (couleurs du logo, `src/core/ui/theme/tokens.ts`) : `theme.accents` (coral, peach, yellow, mint, lavender…), une couleur par module (`MODULE_ACCENTS`), titres en Fraunces (`@expo-google-fonts/fraunces`). Les composants Card, Chip, EmptyState, Avatar acceptent un `accent`.
- **Pas d'accès aux contacts du téléphone** (expo-contacts est natif, Safari iOS ne les expose pas) : import de fichiers vCard (.vcf), plus l'API Contact Picker là où elle existe (Chrome Android).
- **Aucun service tiers de géocodage** : villes GeoNames (> 15 000 hab., CC BY 4.0) embarquées dans `public/data/cities-v1.txt`, générées par `scripts/build-cities.mjs`. Changer de format = nouveau nom de fichier (cache du service worker).
- **Aucun service de tuiles de carte** : fond du monde Natural Earth 1:110m (domaine public) pré-projeté en Equal Earth dans `public/data/world-v1.json` par `node scripts/build-world.mjs` (réutilise `src/modules/friends/geo.ts`, la même projection que les pins). Carte en SVG (`react-native-svg`), pins en `View` par-dessus.
- Fichiers et photos : `src/core/utils/files.ts` (sélecteur depuis un tap, photo réduite à 256 px stockée en data URL dans la base).
- Mise en page : barre latérale au-delà de 768 px (`useLayout().isWide`), barre d'onglets en bas en dessous (avec la marge de la barre d'accueil iPhone), contenu centré avec une largeur max. Texte des champs ≥ 16 px (sinon iOS zoome).

## Notifications : Web Push, 2 créneaux par jour

Décision : **au plus 2 notifications par jour**, un rappel le **matin** (`morning`) et un en **fin d'après-midi** (`afternoon`). Pas de rappel à l'heure précise. Un rappel = un jour + un créneau, jamais une heure.

- Une PWA iOS ne peut pas programmer de notification locale : on utilise le **Web Push** (iOS 16.4+, appli ouverte depuis l'écran d'accueil), même plomberie qu'AdventQuest : clés VAPID, `pushManager.subscribe`, `web-push` dans une fonction Vercel (`api/`), 2 crons Vercel quotidiens (compatibles avec le plan Hobby, précision à l'heure près).
- **Vie privée** : le serveur ne voit jamais le contenu. L'appli regroupe les rappels par (jour, créneau), chiffre le texte en AES-GCM avec une clé générée dans le navigateur (non exportable, gardée dans IndexedDB) et n'envoie que `{ jour, créneau, blob chiffré }`. Le service worker déchiffre au moment d'afficher.
- **Planification / annulation** : l'appli recalcule les rappels des prochains jours et **remplace** tout ce qu'elle avait envoyé (idempotent). Pas d'annulation unitaire côté serveur.
- Stockage côté serveur : tables `push_devices` et `push_digests` dans Supabase (migration dans `supabase/migrations/`), accès uniquement via la clé secrète depuis les fonctions Vercel (RLS sans politique).
- L'appareil s'enregistre avec le jeton Supabase du compte connecté (`Authorization: Bearer`, colonne `push_devices.user_id`) et reçoit un jeton d'appareil pour ses envois suivants.
- Horaires des crons (UTC, dans `vercel.json`) : matin `0 6 * * *`, fin d'après-midi `0 15 * * *` ; fuseau du « jour » côté serveur (`LIFEHUB_TZ`, défaut `Europe/Bucharest`).
- Variables d'environnement Vercel : `EXPO_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:…`), `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `CRON_SECRET`, `LIFEHUB_TZ`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Clés VAPID : `node scripts/generate-vapid.mjs`. Jamais de secret dans le dépôt.
- Après toute modification d'événements ou de rappels, appeler `scheduleSync(db)` (`src/core/notifications`).

## Dépendances : npm public uniquement

- Les paquets viennent **uniquement de https://registry.npmjs.org** (jamais de l'Artifactory Thales configuré dans le `~/.npmrc` global). Le `.npmrc` du projet force ce registre (y compris sur Vercel) : ne pas le supprimer. Lancer `npx` depuis le dossier du projet.
- Après une installation, vérifier : `grep -c artifactory package-lock.json` doit renvoyer 0.
- Installer avec `npx expo install <paquet>` (versions compatibles avec le SDK). Sous Git Bash, `-- --dev` ne passe pas : déplacer ensuite le paquet dans `devDependencies` si besoin.

## Commandes

- `npm start` puis `w` : dev dans le navigateur (le service worker est désactivé sur localhost).
- `npx expo export --platform web` : build de prod dans `dist/` (ce que fait Vercel).
- `npm run typecheck`, `npm run lint`, `npm run format`.
- `npm test` : tests Vitest (logique + SQLite réelle via `node:sqlite`, helper `src/core/db/testing.ts`).
- `npm run db:generate` : génère une migration Drizzle après une modification de `src/core/db/schema.ts` ou d'un `src/modules/<nom>/schema.ts` (à déclarer dans `drizzle.config.ts`).

## Organisation

- `public/` : `index.html` (meta iOS/PWA, enregistrement du service worker), `manifest.webmanifest`, `sw.js`, icônes.
- `src/core/ui` : tokens de thème, composants de base, `Icon`, `useLayout`. `src/core/navigation/tabs.ts` : définition des onglets.
- `src/core/db` : ouverture async (`openDb`), exécuteur de migrations maison (`migrator.ts`, table `_migrations`), `DbProvider` + `useDatabase()`.
- `src/core/auth` : comptes (Supabase Auth), espaces par compte, écran de connexion.
- `src/core/security` : verrou WebAuthn (`webauthn.ts`, `LockProvider`, `useLock`).
- `src/core/db/schema.ts` : modèle commun (person, place, event, reminder, document, tag, entity_tag, note), suppression douce `deleted_at`.
- `src/core/dates` : dates « murales » locales + fuseau, récurrence RRULE (`rrule`, 29 février, fin de mois). `src/core/reminders` : rappels par créneau et regroupement.
- `src/core/agenda` : agenda unifié (occurrences de tous les modules + rappels en avance, sections Aujourd'hui / semaine / mois, grille mensuelle), écrans Aujourd'hui, Calendrier et fiche événement (`/event/[id]`). `src/core/quickAdd` : ajout rapide en une ligne (analyse locale). `src/core/search` : recherche globale sur le modèle commun, groupée par type.
- `src/core/modules/types.ts` : registre des modules (nom, icône, couleur, types d'événements, `linkTo`, `quickActions`). La liste est dans `src/modules/registry.ts` ; les routes la passent aux écrans du cœur (le cœur n'importe jamais un module). Nouveau module = l'ajouter au registre.
- `src/core/data` : CRUD générique (`entities.ts`), corbeille 30 jours (`trash.ts`), entités liées (`related.ts`).
- `src/core/notifications` : clé de chiffrement de l'appareil, abonnement Web Push, synchronisation des créneaux. `api/` : fonctions Vercel. `supabase/migrations/` : tables push, bucket `backups` (à appliquer à la main sur le projet Supabase).
- `src/core/crypto` : clés AES-GCM non exportables dans IndexedDB (`keyStore.ts`). Clé maître du compte (`masterKey.ts`, `masterStore.ts`) : 256 bits aléatoires, enveloppés par la phrase de passe (Argon2id via `hash-wasm`, 64 Mo, 3 passes) et par un code de récupération (`LH-XXXXX-…`, HKDF) ; ce trousseau est copié dans l'en-tête des sauvegardes. Champs sensibles `getFieldCipher()` : `v2:…` avec la clé maître dès qu'elle existe, `v1:…` (clé de l'appareil) encore lisible et rechiffré en v2 à la création de la phrase de passe.
- `src/core/backup` : instantané générique de toutes les tables (`snapshot.ts`, restauration en une transaction, colonnes communes seulement, sauvegarde plus récente refusée), format `.lifehub` (`format.ts` : en-tête clair authentifié + JSON gzip chiffré AES-GCM), Supabase Storage (`remote.ts`, 30 gardées), sauvegarde auto quotidienne au lancement / retour dans l'appli si en ligne (`auto.ts`), écran Réglages › Sauvegarde (`/backup`), bandeau d'Aujourd'hui. Un module déclare ses colonnes chiffrées dans le registre (`encryptedFields`).
- `src/modules/friends` : module Amis (tables `friend_profile` (+ `contact_every_days`), `contact_method`, `postal_address` chiffrée, `friend_like`, `friend_move` (frise des déménagements), `friend_interaction` (dernières nouvelles) ; écrans ; routes dans `src/app/(tabs)/friends/`). L'anniversaire crée un événement annuel + rappels J-7 et J le matin. Vie à distance : carte (`geo.ts`, `components/FriendsMap.tsx`), Heures du monde, « Ça fait longtemps » (rappel hebdo = event `FREQ=WEEKLY` + reminder le dimanche après-midi, texte neutre), « Qui est près de… », stats par pays (`distance.ts`).
- `src/app/debug.tsx` : écran de debug caché (Réglages › Outils de debug).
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
