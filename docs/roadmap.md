# Life Hub — feuille de route

Une session de code par étape. Chaque étape se termine par une appli qui marche. Ne pas passer à la suivante tant que « Terminé quand » n'est pas rempli. Étapes 1–6 dans l'ordre ; 7–13 dans l'ordre voulu.

## Étape 1 — Socle technique

- Expo + TS strict + Expo Router, ESLint, Prettier.
- Structure `src/core/` (db, ui, sécurité, utils) et `src/modules/` (vide).
- Onglets « Aujourd'hui », « Modules », « Réglages » (vides).
- Thème : tokens couleurs, espacements, typo ; clair/sombre selon le système.
- Composants `src/core/ui` : Screen, Card, ListItem, TextField, Button, EmptyState, SearchBar.
- Verrou au lancement et au retour d'arrière-plan après 1 min (biométrie + code de secours).
- SQLite + Drizzle + système de migrations, même sans table métier.
- Réglages : version, verrouillage on/off, délai de verrouillage.

**Terminé quand** : l'appli démarre sur le téléphone, demande la biométrie, affiche les 3 onglets, gère le mode sombre, une migration vide passe.

## Étape 2 — Modèle de données commun

Tables (id UUID, created_at, updated_at, deleted_at) : person, place (avec fuseau IANA), event (RRULE, module d'origine, entité liée type+id), reminder, document, tag + entity_tag, note.
Logique `src/core` : prochaines occurrences, planification/annulation des notifications, « entités liées », corbeille (purge 30 j).
Tests : récurrences (29 février, fin de mois, changement d'heure), rappels, corbeille. Écran de debug caché dans Réglages.

**Terminé quand** : tests verts + un event récurrent de test déclenche une vraie notification.

## Étape 3 — Amis : fiches

friend_profile, contact_method, postal_address (chiffrée), likes. Liste avec recherche/filtres, fiche avec heure locale en direct, formulaire une page avec autocomplétion de ville (lat/lng/fuseau), actions rapides (WhatsApp, Instagram, mail), import expo-contacts manuel. Anniversaire → event annuel + rappels J-7 et J.

**Terminé quand** : 10 amis en < 10 min, retrouver quelqu'un en 2 s, rappel d'anniversaire reçu.

## Étape 4 — Amis : carte et vie à distance

Carte (pins groupés avec photo, mini-fiche), « Heures du monde » (bon moment pour appeler 9h–22h), historique des déménagements en frise, « Ça fait longtemps » (dernier contact, fréquence, notif hebdo), « Qui est près de… » (rayon 150 km par défaut), stats par pays.

**Terminé quand** : tout le monde sur la carte, qui appeler maintenant, amis négligés signalés.

## Étape 5 — Aujourd'hui et calendrier unifié

Sections Aujourd'hui / Cette semaine / Ce mois-ci avec actions rapides, calendrier mensuel + agenda filtrable par module, ajout rapide en une ligne, recherche globale groupée par type, registre des modules (nom, icône, couleur, types d'events).

**Terminé quand** : anniversaires/rappels Amis visibles dans Aujourd'hui et le calendrier ; la recherche retrouve ami, note, lieu.

## Étape 6 — Sauvegarde et synchro chiffrées

Clé maître + phrase de passe (Argon2id/scrypt) dans secure-store, kit de récupération affiché une fois, champs sensibles en XChaCha20-Poly1305 (libsodium), sauvegarde chiffrée vers bucket Supabase (quotidienne en Wi-Fi + manuelle), restauration datée, export local JSON + fichiers en zip (chiffré ou non). Optionnel plus tard : synchro incrémentale LWW par champ.
Tests : chiffrer/déchiffrer, restauration sur base vide, mauvaise phrase refusée.

**Terminé quand** : supprimer l'appli, réinstaller, restaurer, tout est revenu.

## Étape 7 — Famille

Réutilise person + tout le module Amis (factoriser). family_link, arbre simple, dates importantes (fêtes, mariages, décès avec rappel discret désactivable), liste Cadeaux (idée/acheté/offert, historique), vue Noël.

**Terminé quand** : arbre visible, dates familiales dans Aujourd'hui, liste de cadeaux de fin d'année.

## Étape 8 — Animaux

pet (puce chiffrée), contacts (véto, garde, toiletteur), santé (vaccins, antiparasitaires, visites, traitements, poids en graphique), nourriture avec alerte de fin de sac, documents, fiche « Garde » exportable seule (PDF/image).

**Terminé quand** : rappels vaccins/antiparasitaires automatiques, fiche de garde en un tap.

## Étape 9 — Logement

housing (adresse chiffrée, bail, préavis, dépôt), échéances récurrentes, contrats avec rappel de renouvellement, relevés de compteurs + graphique, entretien et incidents, inventaire avec garanties, état des lieux par pièce, contacts utiles.

**Terminé quand** : rappel avant fin de contrat, facture/garantie retrouvée en 10 s.

## Étape 10 — Argent (après l'étape 6)

Aucune connexion bancaire, tout chiffré au repos. Comptes multi-devises, transactions en 2 taps, taux de change (manuel ou API publique sans clé), import CSV avec mapping mémorisé et dédoublonnage, abonnements (coût mensuel/annuel, lien Logement), budgets, objectifs d'épargne, remboursements entre amis, graphiques.

**Terminé quand** : import CSV, dépenses du mois par catégorie, coût annuel des abonnements.

## Étape 11 — Santé (après l'étape 6)

Tout chiffré, notifications neutres (« Rappel santé »), verrou biométrique séparé optionnel. Professionnels, rendez-vous avec récurrence, traitements avec rappels de prise, vaccins, documents, fiche urgence (FR/EN/RO), remboursements, mesures libres avec graphique.

**Terminé quand** : ordonnance en 10 s, rappel de traitement reçu, fiche urgence en 2 taps.

## Étape 12 — Envies

Listes thématiques, items (lien, photo, prix, priorité, statut idée → prévu → fait), ajout via partage système (titre + image de la page), suivi de prix manuel, tirage au sort, archive « Fait » par année.

**Terminé quand** : un lien partagé arrive dans la bonne liste ; consultation des réalisations de l'année.

## Étape 13 — Sorties et voyages

Sorties (lieu, type, personnes, prix, note, photos), carnet de lieux (à retester / à éviter), envie → sortie en un tap. Voyages multi-étapes, itinéraire jour par jour avec fuseaux, réservations hors ligne, amis sur la route, budget multi-devises, checklists de valise, rappels (garde animal, check-in), carte des pays visités, journal.

**Terminé quand** : prochain voyage planifié avec réservations hors ligne ; carte des pays visités.

## Étape 14+ — Bonus

Modèle : « ÉTAPE BONUS — <nom> / Objectif / Respecte le prompt de base / plan court puis code / Terminé quand ».

- [ ] Widgets écran d'accueil
- [ ] Bilan de l'année (« Wrapped »)
- [ ] Scan de documents + OCR local
- [ ] Journal quotidien (« il y a un an »)
- [ ] Administratif (papiers, titres de séjour, impôts FR/RO — sans numéros)
- [ ] Travail et carrière
- [ ] Habitudes (sans culpabilisation)
- [ ] Saisie rapide en langage naturel (parsing local)
- [ ] Version web de consultation (déchiffrement navigateur)
- [ ] Thèmes et personnalisation
- [ ] Raccourcis Siri / Android
- [ ] Mode voyage

## Idées supplémentaires

### Amis

- [ ] « Choses à lui demander » : sujets à suivre par ami (nouveau job, déménagement…), affichés avant un appel
- [ ] Planificateur d'appel de groupe : trouver un créneau raisonnable pour 3-4 amis dans des fuseaux différents
- [ ] Souvenirs ensemble : dernière rencontre, photos, blagues internes
- [ ] Suivi des cartes postales envoyées / reçues, avec carte du monde
- [ ] Tailles et pointures (aussi pour la famille), pour les cadeaux

### Famille

- [ ] Recettes de famille, avec la personne qui les a transmises
- [ ] Mémoire familiale : anecdotes et enregistrements audio
- [ ] Préparation des visites en France : qui voir, quoi rapporter, quoi ramener

### Animaux

- [ ] Journal de croissance en photos + anecdotes
- [ ] Coût annuel réel de l'animal (lien Argent)
- [ ] Fiche « voyager avec » : documents, transport, checklist

### Logement

- [ ] Plantes : rappels d'arrosage par plante, fréquence selon la saison
- [ ] Stock maison : produits ménagers et basiques, alerte « bientôt plus de… »
- [ ] Plan de l'appart avec mesures (murs, fenêtres) pour meubles et rideaux
- [ ] Manuel de l'appart : code wifi, notices des appareils, emplacement du disjoncteur

### Argent

- [ ] Alerte fin de période d'essai gratuite
- [ ] Dépenses partagées (voyage, colocs), façon Tricount
- [ ] Coût par utilisation d'un achat
- [ ] Alerte fin de garantie des appareils

### Santé

- [ ] Questions à poser au médecin, rappelées le jour du rendez-vous
- [ ] Journal de symptômes daté
- [ ] Correspondance FR ↔ RO : médicaments équivalents, vocabulaire médical utile

### Envies

- [ ] Deux horizons : « envies du moment » et « un jour dans ma vie » (bucket list)
- [ ] Agenda culturel à surveiller (concerts, expos, sorties) avec rappel
- [ ] Bilan après coup : « était-ce aussi bien qu'imaginé ? »

### Sorties

- [ ] Historique « avec qui j'ai fait quoi », relié aux fiches amis
- [ ] Billets souvenirs : photos des tickets (concerts, expos, trains)
- [ ] Défis perso (un resto par mois, un musée par trimestre…)

### Nouveaux modules

- [ ] Collections : matériel d'art, livres, objets ; inventaire anti-doublons + wishlist
- [ ] Cuisine : recettes, menus de la semaine, liste de courses générée
- [ ] Garde-robe : vêtements, tailles par marque, prêtés / au pressing
- [ ] Apprentissage : langues, cours, certifications, livres techniques, progression
- [ ] Objectifs de l'année : découpés par trimestre, point mensuel
- [ ] Vie numérique : liste des comptes et abonnements (sans mots de passe), procédure en cas de changement de numéro
- [ ] Dossier d'urgence : qui prévenir, où sont les papiers et assurances
- [ ] Capsule temporelle : lettre à soi-même verrouillée jusqu'à une date

### Liens entre modules

- [ ] Cadeau acheté → rayé de la liste Famille, compté dans Argent, « fait » dans Envies
- [ ] Voyage prévu → demande de garde (Animaux), amis sur la route, budget voyage, checklist valise
- [ ] Tableau de bord de vie mensuel : amis contactés, sorties, dépenses, envies réalisées

### Voyages — avant le départ

- [ ] Wishlist de destinations : budget estimé, meilleure saison, durée idéale
- [ ] Épargne par voyage : objectif, montant à mettre de côté par mois jusqu'au départ (lien Argent)
- [ ] Comparateur d'options : vol vs train vs bus, hébergements, avec prix et durée
- [ ] Suivi manuel du prix des billets (historique des prix vus)
- [ ] Détection de chevauchement : alerte si deux voyages prévus tombent aux mêmes dates
- [ ] Jours de congé : utilisés / restants, ponts à exploiter
- [ ] Checklist à rebours (J-30, J-7, J-1) : validité du passeport, carte européenne d'assurance maladie, assurance, devises, forfait mobile
- [ ] Compte à rebours jusqu'au départ (aussi en widget)

### Voyages — pendant

- [ ] Saisie de dépense rapide en devise locale, conversion automatique, fonctionne hors ligne
- [ ] Budget journalier restant (« il te reste 45 € pour aujourd'hui »)
- [ ] Catégories voyage : transport, logement, nourriture, activités, souvenirs
- [ ] Dépenses partagées avec les compagnons de voyage, qui doit combien à qui
- [ ] Frais bancaires et de change notés à part

### Voyages — après

- [ ] Coût total réel, coût par jour, coût par personne
- [ ] Prévu vs réel, écart par catégorie
- [ ] Remboursements en attente après le voyage (lien Amis)
- [ ] Note du voyage, « à refaire ? », conseils pour la prochaine fois
- [ ] Récap partageable (carte, photos, chiffres clés), sans les montants si je le souhaite

### Voyages — statistiques

- [ ] Total dépensé en voyages par an, part du budget annuel
- [ ] Voyage le plus cher / le moins cher par jour, pays le moins cher
- [ ] Carte des pays et villes visités, date de première visite, % par continent
- [ ] Kilomètres parcourus, nombre de vols, temps passé en transport, estimation CO₂
- [ ] Points et miles de fidélité par programme

### Voyages — lien avec Argent

- [ ] Tag « voyage » sur les transactions, rattachement à un voyage précis
- [ ] Proposition automatique : les dépenses faites pendant les dates d'un voyage sont suggérées pour ce voyage
- [ ] Les achats faits avant le départ (billets, hôtel, assurance) sont comptés dans le coût du voyage, même payés des mois avant
- [ ] Import des vols depuis mon appli de suivi de vols

### Nouveaux modules (suite)

- [ ] Side projects : idées d'applis, statut, stack, liens repo, noms de domaine et dates de renouvellement, coûts serveurs (lien Argent)
- [ ] Créativité : carnet de dessins (photos datées), projets en cours, défis (un dessin par jour…), palettes et matériel utilisé (lien Collections)
- [ ] Chronologie de vie : lieux habités, études, jobs, grands événements, en frise interactive
- [ ] Événements à organiser : anniversaire, fête, crémaillère ; invités (lien Amis), tâches, budget, liste de courses
- [ ] Colis et retours : suivi des colis, date limite de retour, remboursement reçu ou non
- [ ] Prêts : ce que j'ai prêté ou emprunté, à qui, depuis quand, avec un rappel
- [ ] Cartes cadeaux et bons d'achat : solde, date d'expiration, rappel avant expiration
- [ ] Cartes de fidélité : code-barres affichable en caisse, regroupées par pays
- [ ] Carnet de services : coiffeur, cordonnier, garagiste, couturière, par ville, avec prix et avis perso
- [ ] Transport : abonnements, cartes de transport par ville, entretien du vélo, trajets réguliers
- [ ] Sport et activité : séances, randonnées (tracé, dénivelé), sans objectifs imposés
- [ ] Moments heureux : une ligne quand quelque chose de bien arrive, relu en fin d'année
- [ ] Inbox d'idées : capture rapide de n'importe quelle pensée, à trier plus tard dans le bon module
- [ ] Citations et mots : phrases lues ou entendues, expressions en roumain apprises
- [ ] Déménagement : checklist d'un déménagement (même à l'étranger), changements d'adresse à faire, résiliations, cartons numérotés avec leur contenu
- [ ] Musique : concerts et festivals vus, artistes à voir en live, alerte quand l'un passe près de chez moi
