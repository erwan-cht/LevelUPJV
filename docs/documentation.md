# LevelUPJV : documentation technique

> État au 13/11/2026. Ce document décrit l'existant : le front, l'API et la base de données, entièrement reliés.
> Voir aussi : [`resume.md`](resume.md) (choix de stack, feuille de route) et [`cahier-des-charges.md`](cahier-des-charges.md) (besoins).

## 1. Vue d'ensemble

LevelUPJV est une plateforme de défis de programmation gamifiée pour les étudiants du BUT Informatique (IUT d'Amiens). Les défis sont corrigés automatiquement. Les étudiants gagnent des points, montent de niveau, se comparent au classement et s'affrontent en duel. Les enseignants suivent la promo et créent des défis.

```
LevelUPJV/
├── front/        Application React (existante)
├── back/         API Express et base de données Prisma (schéma, migrations, seed)
├── docker-compose.yml   PostgreSQL pour le développement
├── docs/         Documentation (ce dossier)
├── maquettes/    Maquettes HTML d'origine
└── README.md
```

## 2. Stack

| Couche | Techno | Statut |
|---|---|---|
| Front | React 19, Vite 8, TypeScript (mode strict) | Fait |
| Style | Tailwind CSS 4 (plugin Vite) | Fait |
| Routage | React Router 7 (`react-router-dom`) | Fait |
| Icônes | `lucide-react` | Fait |
| Police | Poppins (Google Fonts) | Fait |
| Back | Node.js 24, Express 5, TypeScript | Fait |
| Base de données | PostgreSQL 16 et Prisma 7 (Docker Compose) | Fait (Erwan) |
| API | Express 5, jetons JWT (`jsonwebtoken`), mots de passe `bcryptjs` | Fait |
| Temps réel | Duels : relecture toutes les 2 s ; Socket.IO à venir | Provisoire |
| Environnement | Docker Compose (PostgreSQL) | Fait |
| CI | GitHub Actions | À venir |

## 3. Lancer le projet

Prérequis : Node.js récent et npm.

```bash
cd front
npm install
npm run dev       # http://localhost:5173
npm run build     # vérification des types (tsc) puis build de production
npm run preview   # sert le build de production
```

**Lancer toute la chaîne** (base, API, front, dans trois terminaux) :

```bash
cd back && npm run db:up     # PostgreSQL (Docker Desktop démarré)
cd back && npm run dev       # API : http://localhost:3001
cd front && npm run dev      # site : http://localhost:5173
```

**Se connecter :** la connexion est réelle (comptes du seed, mot de passe `levelup123`). Choisis l'onglet du bon profil puis saisis `oscar.lescot` (étudiant), `m.dupuis` (enseignant) ou `admin.dsi` (administrateur). Le bouton « Se connecter avec le compte UPJV » connecte directement le compte de test du profil choisi.

**Après un `git pull` :** `cd back && npm install && npm run db:migrate` (nouvelles tables), puis `npm run db:seed` pour remettre les comptes de démonstration à jour ; `cd front && npm install`.

**Voir le rendu mobile :** F12, puis Ctrl + Maj + M.

## 4. Structure du front

```
front/src/
├── main.tsx              Point d'entrée : BrowserRouter + AuthProvider
├── App.tsx               Table des routes
├── auth.tsx              Connexion (contexte React, jeton JWT et rôle dans localStorage)
├── api.ts                Appels à l'API et hook useApi
├── me.tsx                Utilisateur connecté (points, niveau, rang)
├── format.ts             Libellés et dates
├── subjects.ts           Couleurs des matières et des ligues
├── types.ts              Types partagés (futur contrat avec l'API)
├── index.css             Tailwind + charte (couleurs, police)
├── components/
│   ├── ui.tsx            Briques communes (Card, Tabs, ProgressBar, Toggle…)
│   ├── Header.tsx        En-tête et navigation (étudiant et enseignant)
│   ├── layout/           Logo, Footer, Layouts (StudentLayout, TeacherLayout, AdminLayout)
│   └── …                 Blocs du tableau de bord (HeroCard, Ranking, Badges…)
└── pages/                Une page par route
    ├── teacher/          Pages de l'espace enseignant
    └── admin/            Pages de l'espace administrateur (comptes, promotions, contenus, référentiel)
```

### 4.1 Routes

| Route | Page | Accès |
|---|---|---|
| `/connexion` | `Connexion.tsx` | Public |
| `/mot-de-passe-oublie` | `MotDePasseOublie.tsx` | Public |
| `/examen` · `/examen/:code` | `Examen.tsx` (page à part, sans le menu) | Étudiant |
| `/` | `Dashboard.tsx` | Étudiant |
| `/cours` | `Cours.tsx` (bibliothèque : cours par matière, recherche, lecteur PDF) | Étudiant |
| `/defis` | `Defis.tsx` | Étudiant |
| `/defis/:id` | `DefiDetail.tsx` | Étudiant |
| `/classement` | `Classement.tsx` | Étudiant |
| `/duels` | `Duels.tsx` | Étudiant |
| `/duels/:id` | `DuelLive.tsx` | Étudiant |
| `/profil` | `Profil.tsx` | Étudiant |
| `/succes` | `Succes.tsx` | Étudiant |
| `/personnage` | `Personnage.tsx` (skin, chapeau/casque, tenue, fond) | Étudiant |
| `/parametres` | `Parametres.tsx` | Étudiant |
| `/parametres/mot-de-passe` | `MotDePasse.tsx` | Étudiant |
| `/enseignant` | `teacher/MesPromos.tsx` | Enseignant |
| `/enseignant/challenges` | `teacher/CreerDefi.tsx` | Enseignant |
| `/enseignant/cours` | `teacher/CoursEnseignant.tsx` (déposer, masquer, supprimer un cours) | Enseignant |
| `/enseignant/examens` · `/enseignant/examens/:code` | `teacher/Examens.tsx` · `teacher/ExamenSuivi.tsx` | Enseignant |
| `/enseignant/examens/:code/rejeu/:userId` | `teacher/ExamenRejeu.tsx` (rejeu de la copie d'un étudiant) | Enseignant |
| `/enseignant/arene/generer` · `/enseignant/arene/photo` | `arena/ArenaGenerator.tsx` · `arena/ArenaPhoto.tsx` (arène à partir d'un schéma, envoi de la photo depuis le téléphone) | Enseignant |
| `/enseignant/competences` | `teacher/Competences.tsx` | Enseignant |
| `/enseignant/aide` | `teacher/Aide.tsx` | Enseignant |
| `/enseignant/parametres` | `Parametres.tsx` | Enseignant |
| `/enseignant/parametres/mot-de-passe` | `MotDePasse.tsx` | Enseignant |
| `/admin` | `admin/Comptes.tsx` | Administrateur |
| `/admin/promotions` | `admin/Promotions.tsx` | Administrateur |
| `/admin/contenus` | `admin/Contenus.tsx` | Administrateur |
| `/admin/referentiel` | `admin/Referentiel.tsx` | Administrateur |
| `/admin/parametres` | `Parametres.tsx` | Administrateur |
| `/admin/parametres/mot-de-passe` | `MotDePasse.tsx` | Administrateur |

Toute autre adresse redirige vers `/`.

### 4.2 Authentification et mises en page

- `auth.tsx` expose `AuthProvider` et le hook `useAuth()` (`role`, `login(identifiant, mot de passe)`, `logout`). `login` appelle l'API ; le jeton JWT renvoyé est conservé dans `localStorage` (`levelupjv-token`) avec le rôle (`levelupjv-role`). Si l'API répond 401 (jeton expiré), l'utilisateur est renvoyé à la connexion.
- `api.ts` : fonction `api()` (ajoute le jeton, gère les erreurs) et hook `useApi(chemin)` (chargement, erreur, rechargement). En développement, Vite redirige `/api` vers `http://localhost:3001`.
- `me.tsx` : `MeProvider` et `useMe()` donnent l'utilisateur connecté (points, niveau, rang pour un étudiant ; nom pour l'en-tête des autres rôles) à toutes les pages ; `refreshMe()` met à jour l'en-tête après un gain de points.
- `StudentLayout`, `TeacherLayout` et `AdminLayout` (`components/layout/Layouts.tsx`) entourent les pages : en-tête, contenu, pied de page.
  - Sans rôle : redirection vers `/connexion`.
  - Un utilisateur qui ouvre l'espace d'un autre rôle est renvoyé vers son accueil (`homeFor(role)` dans `auth.tsx`).
- `Header.tsx` : navigation avec lien actif, menu burger sur mobile, menu du compte (profil, déconnexion).

### 4.3 Composants communs (`components/ui.tsx`)

| Composant | Rôle |
|---|---|
| `Card`, `CardTitle` | Panneau gris arrondi et son titre |
| `ProgressBar` | Barre de progression accessible |
| `Avatar` | Pastille avec initiales |
| `Tabs`, `Segmented` | Onglets et boutons exclusifs |
| `Toggle` | Interrupteur (rôle `switch`) |
| `Breadcrumb`, `PageTitle` | Fil d'Ariane et titre de page |
| `DifficultyDots`, `CodeBlock`, `Delta` | Difficulté, code numéroté, évolution de rang |
| `buttonPrimary`, `buttonBrand`, `buttonOutline`, `inputClass` | Classes Tailwind partagées pour boutons et champs |

### 4.4 Charte graphique

Définie dans `index.css` (`@theme`) :

| Jeton | Couleur | Usage |
|---|---|---|
| `navy` | `#26314f` | Texte, boutons, bandeaux |
| `brand` | `#ef8a0e` | Accent orange, points |
| `brand-light` | `#fdf0dc` | Fonds d'accentuation |
| `page` / `panel` | `#f5f6f8` / `#ebeef3` | Fond de page / panneaux |
| `muted` | `#6b7385` | Texte secondaire |

Couleur par matière (`subjects.ts`, `subjectStyles`) : Bases de données en bleu, Algorithmique en orange, Développement web en marine, Réseaux et systèmes en rouge.

## 5. Les pages en détail

| Page | Fonctionnement |
|---|---|
| **Connexion** | Onglets Étudiant / Enseignant, affichage du mot de passe, message d'erreur renvoyé par l'API (identifiants faux, compte suspendu ou en attente). Redirige selon le rôle. Le lien « Mot de passe oublié ? » mène à une page dédiée. |
| **Mot de passe oublié** | Page publique : on saisit son identifiant ou son e-mail, la demande est transmise à un administrateur (la réponse est la même que le compte existe ou non). |
| **Tableau de bord** | Bienvenue (niveau, XP, rang et son évolution sur 7 jours), « Mes défis » (onglets), activité sur 7 jours, badges et prochain badge, classement promo/groupe, objectifs du jour, camarades en ligne. |
| **Défis** | Résumé par matière, recherche, filtres (niveau, statut), tri (recommandé, points, durée), favoris. « Recommandé » : défis proposés par un enseignant à ton groupe. |
| **Page d'un défi** | Éditeur SQL, « Exécuter » et « Valider » (correction automatique sur le jeu de données du défi), tables disponibles, résultat attendu et obtenu, 3 indices débloquables (leur coût est déduit du gain quand le défi est réussi). |
| **Classement** | Podium, tableau (recherche, promo/groupe), ligues (seuils fournis par l'API), évolution du rang, histogramme des points par semaine. |
| **Duels** | Choix de la matière, du niveau et du type de duel, invitations reçues (accepter/refuser), camarades de la promo avec leur présence. Les duels portent sur les défis SQL. |
| **Duel en direct** (`/duels/:id`) | Attente de l'adversaire, chrono de 10 minutes, éditeur SQL, « Exécuter » et « Soumettre », progression de l'adversaire, fil du duel, victoire, égalité ou abandon. La page relit l'état toutes les 2 secondes. |
| **Profil** | Quatre onglets (aperçu, badges, historique, compétences BUT), carte de chaleur des 12 dernières semaines, lien vers les paramètres. |
| **Changer le mot de passe** | Page dédiée (depuis les paramètres) : mot de passe actuel, nouveau mot de passe avec indicateur de robustesse et règles en direct, confirmation, affichage possible des saisies. |
| **Paramètres** | Page commune aux trois profils, ouverte depuis le menu du compte : informations du compte, photo de profil, lien vers la page de changement de mot de passe, et (étudiants) confidentialité : apparaître au classement, accepter les duels. |
| **Succès** | Tous les badges avec leur progression ; « Réclamer » crédite la récompense en points. |
| **Mes promos** | Statistiques de la promo (filtrables par promotion, groupe et période), notions où la promo bloque, assignation d'un challenge à un groupe (il devient « recommandé » chez les étudiants), étudiants à accompagner, compétences. |
| **Créer un défi** | Formulaire en 5 sections, aperçu étudiant en direct, liste de contrôle avant publication. L'enregistrement vérifie que la requête de référence s'exécute sur le jeu de données. |
| **Compétences / Aide** | Acquisition moyenne de la promo par compétence ; questions fréquentes. |
| **Espace administrateur** | Comptes (création avec mot de passe provisoire, suspension, suppression, réinitialisation), promotions et groupes, modération des contenus, référentiel de compétences, journal d'administration (`admin/store.tsx`). Ajouté par Tom. |

## 6. D'où viennent les données

Plus aucune donnée n'est écrite en dur dans le front : chaque page lit l'API (`api.ts`) et la base PostgreSQL. Il ne reste côté front que des réglages d'affichage :

| Fichier | Contenu |
|---|---|
| `subjects.ts` | Couleurs et abréviations des matières, couleurs des ligues |
| `format.ts` | Libellés des rôles et statuts, mise en forme des dates (« Hier, 17:55 ») |
| `types.ts` | Types partagés avec l'API |

Les chiffres affichés (points, rang, statistiques de promo…) sont calculés par l'API à partir de l'activité réelle : tentatives, gains de points, duels.

## 6 bis. Base de données (`back/`)

Mise en place par Erwan : PostgreSQL sous Docker, schéma et migrations Prisma, données de test.

```bash
cd back
npm install
cp .env.example .env     # une seule fois
npm run db:up            # démarre PostgreSQL (Docker Desktop doit tourner)
npm run db:migrate       # applique les migrations (crée ou met à jour les tables)
npm run db:seed          # données de démonstration
npm run db:studio        # interface web pour voir les données
```

Autres scripts : `db:down` (arrête la base), `db:generate` (client Prisma), `db:reset` (remet la base à zéro). Après un `git pull` qui contient une nouvelle migration : `npm install`, `npm run db:migrate`, puis `npm run db:seed` si besoin.

**Fichiers :** `prisma/schema.prisma` (schéma), `prisma/migrations/` (à commiter après chaque modification), `prisma/seed.ts` (données de démonstration), `src/db.ts` (connexion), `.env.example` (variables à copier).

**Modèles :**

| Domaine | Modèles |
|---|---|
| Utilisateurs | `User` (rôle, statut, préférences), `Group`, `Promotion` |
| Défis | `Challenge`, `TestCase`, `Hint`, `Favorite`, `Attempt`, `Assignment` (défi proposé par un enseignant à un groupe) |
| Compétences | `Competence`, `ChallengeCompetence` |
| Gamification | `PointEvent`, `Badge` (règle : mesure et seuil), `UserBadge` |
| Duels | `Duel`, `DuelEvent` (fil du duel) |
| Administration | `AuditLog` (journal d'administration), `PasswordResetRequest` (demandes de mot de passe oublié) |
| Arène live | `ArenaSession`, `ArenaChallenge`, `ArenaAnswer` (pas encore utilisés) |
| Bibliothèque de cours | `Course` (titre, auteur, matière, texte de chaque page, visible ou masqué, déposé par) ; le PDF est sur le disque du serveur, dans `COURSES_DIR/<slug>.pdf` |
| Examen surveillé | `ExamSession`, `ExamChallenge`, `ExamParticipant` (état de la copie, sorties de page), `ExamAnswer` (dernière réponse par défi), `ExamEvent` (journal de surveillance) |

Énumérations : `Role`, `AccountStatus`, `ContentStatus`, `Difficulty`, `ChallengeType`, `Subject`, `AttemptStatus`, `DuelStatus`, `ArenaStatus`, `ExamStatus`, `ExamSeatStatus`.

**Le seed remet les comptes de démonstration à zéro à chaque lancement** (mot de passe, statut, groupe, points, activité, badges, duels). Les comptes créés à la main et les défis créés par les enseignants ne sont pas touchés. Comptes : `oscar.lescot` (étudiant), `m.dupuis` (enseignant), `admin.dsi` (administrateur), mot de passe `levelup123` ou la valeur de `SEED_PASSWORD`. Le seed ne génère aucune activité : les comptes de démonstration repartent avec 0 point, sans tentative, badge ni duel. Les points, classements et statistiques ne reflètent donc que de vraies actions.

## 6 ter. API (`back/src/`)

Serveur Express (`server.ts`) qui lit et écrit dans PostgreSQL via Prisma. Toutes les routes sont sous `/api`. Sauf la connexion, elles demandent le jeton dans l'en-tête `Authorization: Bearer <jeton>`. Chaque route est limitée à un rôle (étudiant, enseignant ou administrateur).

**Accès.** Le compte est relu en base à chaque requête : un compte suspendu ou supprimé perd l'accès immédiatement, sans attendre l'expiration du jeton. Cette lecture note aussi la présence (« en ligne » = requête dans les 5 dernières minutes).

**Tous les rôles et espace étudiant** (`routes.ts`, `profile.ts`, `duels.ts`)

| Méthode et route | Rôle |
|---|---|
| `POST /api/auth/login` | Connexion (`identifiant` : e-mail ou partie avant `@`, `password`). Refuse les comptes suspendus ou en attente. |
| `POST /api/auth/forgot` | Mot de passe oublié (public) : met une demande en attente pour les administrateurs. Même réponse que le compte existe ou non ; une seule demande en attente par compte ; 60 demandes par tranche de 10 minutes pour tout le site. |
| `GET /api/me` | Utilisateur connecté : niveau, XP, points, ligue, rang et évolution, personnage choisi |
| `GET /api/cosmetics` · `PUT /api/cosmetics` | Personnage (`cosmetics.ts`) : catalogue avec ce qui est débloqué, puis enregistrement du choix (`skin`, `hat`, `outfit`, `background`, `showCharacter`). Un objet verrouillé, inconnu ou de la mauvaise catégorie est refusé (400). |
| `GET /api/dashboard` | Tableau de bord : défis, classements, activité 7 jours, badges, objectifs, série, camarades en ligne |
| `GET /api/ranking?scope=promo` ou `groupe` | Classement, ligues, points des 6 dernières semaines |
| `GET /api/challenges` · `GET /api/challenges/:id` | Catalogue (état, favoris, recommandations) · détail (la solution n'est jamais envoyée) |
| `POST /api/challenges/:id/run` · `attempt` · `hints` · `favorite` | Exécuter · corriger (points au **premier** succès) · débloquer un indice · favori |
| `GET /api/profile` | Statistiques, carte de chaleur, historique, progression par matière, compétences, préférences |
| `PATCH /api/me/settings` | Préférences (apparaître au classement, accepter les duels) |
| `PUT` · `DELETE /api/me/avatar` | Photo de profil (tous les rôles) : image JPEG, PNG ou WebP réduite à 128 px, vérifiée d'après son contenu réel, 60 Ko maximum |
| `POST /api/me/password` | Changer son mot de passe (tous les rôles) : demande l'actuel, 8 caractères minimum pour le nouveau |
| `GET /api/achievements` · `POST /api/achievements/:id/claim` | Succès et progression · réclamer la récompense (une seule fois) |
| `GET /api/duels` · `POST /api/duels` | Vue d'ensemble · lancer une invitation (adversaire choisi ou tiré au hasard) |
| `GET /api/duels/:id` | État du duel (chrono, progression, fil) ; tranche le duel si le chrono est écoulé |
| `POST /api/duels/:id/accept` · `decline` · `abandon` · `run` · `submit` | Répondre à l'invitation, abandonner, exécuter, soumettre une réponse |

**Enseignant** (`teacher.ts`, préfixe `/api/teacher`) : `GET /overview?promoId&groupId&period` (statistiques, notions, étudiants à accompagner, compétences), `GET /competences`, `GET /options`, `POST /assignments` (proposer un défi à un groupe ou une promo), `POST /challenges` (créer un défi : la requête de référence est testée avant l'enregistrement).

**Administrateur** (`admin.ts`, préfixe `/api/admin`) : `accounts` (liste, création, modification, `status`, `delete`, `reset-password`), `promotions` (création, groupes, référent, suppression), `contents` (publier, masquer, brouillon), `competences` (référentiel), `password-requests` (demandes « mot de passe oublié » : générer un mot de passe provisoire, ce qui traite la demande, ou l'écarter), `audit` (journal). Chaque modification est inscrite dans le journal. Un administrateur ne peut ni se suspendre ni se supprimer.

**Examen surveillé** (`exam.ts`, règles dans `examLogic.ts`) : l'enseignant crée un examen (1 à 10 défis SQL corrigés automatiquement, 5 à 240 min) et obtient un code ; les étudiants l'entrent sur `/examen`. Pendant l'examen, toute sortie de page (onglet caché, fenêtre quittée, page fermée ou rechargée) est signalée par le navigateur : la copie passe à « bloquée », le serveur refuse alors toute exécution et tout enregistrement, et l'enseignant est alerté en direct (bandeau, son, notification du navigateur s'il l'a autorisée). Il choisit de **débloquer** l'étudiant ou de **clore sa copie** ; sans décision, l'étudiant reste bloqué. Les réponses sont enregistrées automatiquement et corrigées en silence ; la note n'apparaît qu'à la fin. Temps réel par SSE, comme l'Arène.

| Méthode et route | Rôle |
|---|---|
| `GET /api/exams/challenges` · `GET /api/exams/mine` · `POST /api/exams` | Enseignant : défis utilisables · ses examens · créer (`title`, `durationMin`, `challengeIds`) |
| `POST /api/exams/:code/start` · `finish` | Enseignant : lancer · terminer avant la fin du temps |
| `POST /api/exams/:code/seats/:userId/unlock` · `exclude` · `GET …/seats/:userId` | Enseignant : débloquer · clore la copie · lire la copie |
| `POST /api/exams/join` · `POST /api/exams/:code/leave` | Étudiant : entrer avec le code · signaler une sortie de page (bloque la copie) |
| `POST /api/exams/:code/run` · `answer` · `submit` | Étudiant : exécuter · enregistrer sa réponse · rendre sa copie |
| `GET /api/exams/:code/stream` | Flux en direct (vue enseignant ou étudiant) |

`GET /api/health` vérifie que l'API répond.

**Fichiers :** `routes.ts`, `profile.ts`, `duels.ts`, `teacher.ts`, `admin.ts` (routes) ; `services.ts` (classement, résumé de l'utilisateur, points) ; `badges.ts` (règles des badges) ; `sql.ts` (correction SQL) ; `auth.ts` (jetons, droits, présence) ; `format.ts` (niveau, ligue, libellés).

**Correction SQL :** chaque exécution utilise une base SQLite jetable en mémoire (`node:sqlite`, intégré à Node 24), chargée avec le jeu de données du défi. Seule une requête `SELECT` ou `WITH` est acceptée. Le résultat est comparé à celui de la requête de référence (valeurs et nombre de colonnes ; l'ordre compte si la référence contient `ORDER BY`, ou selon le choix de l'enseignant). Les défis non SQL ne sont pas encore corrigeables.

**Règles de jeu :**
- niveau = XP ÷ 200 + 1 ; ligue selon les points (Bronze, Argent dès 2 000, Or dès 3 000…) ; rang = position par points dans la promo, évolution = rang actuel contre rang d'il y a 7 jours.
- un défi rapporte ses points une seule fois, à la première réussite, moins le coût des indices utilisés (jamais en dessous de 0). Débloquer un indice ne retire aucun point sur le moment.
- un badge est gagné quand sa mesure atteint son seuil (défis réussis, série, duels gagnés, rang…) ; la récompense est créditée à la réclamation.
- un duel dure 10 minutes ; le premier à obtenir le résultat attendu gagne 60 points (duel classé). Au bout du chrono, celui qui a le plus avancé l'emporte ; à égalité, personne ne gagne.

**Configuration :** variables dans `back/.env` (`DATABASE_URL`, `JWT_SECRET`, `PORT`), voir `.env.example`.

## 6 quater. Contre-exemples et arène générée (07/12/2026)

### Chasseur de contre-exemples (`counterexample.ts`)

La correction compare la réponse à la requête de référence sur un seul jeu de données : une requête fausse peut passer par chance. Quand une réponse passe, le serveur cherche donc une autre base, au même schéma, où les deux requêtes ne donnent pas le même résultat. Décider si deux requêtes SQL sont équivalentes est indécidable en général : on ne prouve rien, on cherche un contre-exemple.

1. **Bases voisines**, de la plus proche du jeu de données à la plus éloignée : même base lue dans l'autre sens (`PRAGMA reverse_unordered_selects`, pour un `ORDER BY` oublié), extraits, valeurs échangées dans une colonne, constantes lues dans les deux requêtes (« > 50 » donne 49, 50 et 51), lignes ajoutées, puis `NULL`. Au plus 600 bases, 0,4 s.
2. **Comparaison** des deux requêtes sur chaque base, dans une transaction annulée ensuite (`PRAGMA query_only`).
3. **Réduction** de la base trouvée par *delta debugging* (ddmin) : on retire des paquets de lignes tant que la différence subsiste, puis on rend aux cellules modifiées leur valeur d'origine quand c'est possible.

Règles d'équité (une base que l'énoncé exclut ne prouve rien) : le schéma est respecté (clés, `UNIQUE`, `NOT NULL`, `CHECK`) ; les clés étrangères, déclarées ou devinées d'après les noms et les données, ne pointent jamais dans le vide ; une colonne de texte dont toutes les valeurs diffèrent (un nom) le reste, on ne fabrique pas d'homonymes ; le résultat attendu ne doit être ni vide ni ambigu (pas d'ex æquo dans le tri de la référence, vérifié en triant dans les deux sens) ; un `NULL` placé dans une colonne qui n'en contenait pas ne donne qu'un avertissement.

Effet sur `POST /api/challenges/:id/attempt` : la réponse porte `counterexample` (tables réduites, cellules modifiées, résultat attendu et obtenu, nombre de bases essayées) et `refused`. Réglage par défi, `settings.counterexample` (formulaire « Créer un défi ») : `strict` (par défaut, la réponse est refusée), `warn` (acceptée, contre-exemple montré), `off`. La variable d'environnement `COUNTEREXAMPLE_MODE=warn|off` plafonne ce réglage pour tout le site sans redéployer. `POST …/explain` et `…/tutor` acceptent `counterexample: true` pour rejouer la visualisation, et le tuteur, sur la base réduite.

En duel (`POST /api/duels/:id/submit`), la règle est la même en mode strict : une réponse qui ne passe que par chance est refusée et ne gagne pas le duel. Le joueur reçoit le contre-exemple, sa progression reste en deçà d'une solution complète et le fil du duel le signale.

Limites : la chasse s'applique à la page d'un défi et aux duels (pas à l'arène ni aux examens) ; ne rien trouver n'est pas une preuve ; les jeux de données avec déclencheurs, colonnes calculées ou tables virtuelles ne sont pas chassés.

### Arène à partir d'un schéma (`generator.ts`, `arenaGen.ts`)

L'enseignant photographie un schéma (ou le décrit en texte) ; la plateforme en tire une base, des données et des défis, et ouvre une arène dessus. Le modèle de langage n'est jamais cru sur parole :

- **schéma** : lu par le modèle (image ou texte), puis renommé, borné et validé par le serveur (6 tables, 10 colonnes, noms sans accent ni mot réservé, une clé primaire par table, clés étrangères vérifiées) ;
- **données** : les lignes proposées sont filtrées (types, clés primaires, clés étrangères en cascade) et le script SQL est écrit par le serveur ;
- **défis** : chaque requête de référence est exécutée ; le défi n'est gardé que si elle tourne, renvoie un résultat exploitable, se laisse visualiser pas à pas et trie sans ex æquo. Les défis refusés repartent une fois au modèle avec la raison du refus.

| Méthode et route | Rôle |
|---|---|
| `GET /api/arena/generate/info` | L'IA est-elle activée sur ce serveur ? |
| `POST /api/arena/generate` | `image` (data URL JPEG, PNG ou WebP, 4 Mo au plus) ou `text`, `count` (2 à 6). Réponse en flux : une ligne par étape, puis la séance. 12 générations par heure et par enseignant. |
| `POST /api/arena/generated` | Séance relue par l'enseignant (`tables`, `challenges`, `timeLimitSec`) : tout est revérifié, les défis sont enregistrés en **brouillon** (hors catalogue) et la salle est ouverte. |
| `POST` · `GET /api/arena/generate/photo` | Boîte de dépôt : la photo prise sur le téléphone (même compte) arrive sur l'écran où la génération démarre. En mémoire, dix minutes, remise une seule fois. |

Il faut une clé d'IA (`GEMINI_API_KEY` ou `ANTHROPIC_API_KEY`) ; sans elle, l'écran le dit. Le palier gratuit de Gemini est irrégulier (modèle « surchargé », réponse lente) : la génération refait deux essais, et `llm.ts` passe à un modèle de remplacement quand le premier répond 503, 429 ou 404, ou tarde trop (`GEMINI_FALLBACK_MODELS`, voir `.env.example`). Essai réel du 07/12/2026 : photo d'un modèle entité-association manuscrit, quatre tables lues sans erreur, séance de cinq défis vérifiés prête en 10 à 15 s quand le fournisseur répond. Le navigateur réduit la photo à 1 800 px avant l'envoi. En production, nginx doit laisser passer ce corps de requête : voir le bloc `location /api/arena/generate` de `deploy/nginx/levelupjv.conf`.

### Rejeu des copies d'examen (`examReplay.ts`, routes dans `exam.ts`)

Pendant un examen surveillé, le navigateur de l'étudiant note chaque modification du texte d'une réponse : l'heure, la portion remplacée, le texte inséré et la manière (frappe, collage, suppression, coupure, annulation). Ces modifications partent par lots toutes les quatre secondes (et à chaque sortie de page) vers la table `ExamKeylog`. Rejouées dans l'ordre, elles redonnent le texte à chaque instant : l'enseignant regarde la réponse s'écrire.

- **Écran de rejeu** (bouton « Rejeu » du suivi d'examen) : lecture à vitesse réglable, pauses raccourcies, curseur, frise où sont repérés les blocs insérés d'un coup et les sorties de page ; chaque bloc est cliquable.
- **Ce qui est signalé** : un texte de 30 caractères ou plus arrivé d'un coup (collage, ou insertion arrivée autrement) ; la part du texte venue de collages ; une réponse enregistrée qui ne se retrouve à aucun moment du journal (saisie autrement, ou enregistrement interrompu). Un collage de son propre texte (coupé puis recollé) est reconnu et n'est pas compté.
- **Ce que ça ne prouve pas** : d'où vient un texte collé. Le rejeu montre un moment à regarder ; la décision reste à l'enseignant.
- **Information et conservation** : les étudiants sont prévenus à l'entrée de l'examen ; les journaux sont effacés au bout de `KEYLOG_RETENTION_DAYS` jours (90 par défaut), les copies et les notes restent. Au plus 60 000 modifications par étudiant et par examen.

| Méthode et route | Rôle |
|---|---|
| `POST /api/exams/:code/keys` | Étudiant : lots de modifications (`batches` : `challengeId`, `batchId`, `events`). Un lot renvoyé après une coupure n'est compté qu'une fois. |
| `GET /api/exams/:code/keylog` | Enseignant : résumé par étudiant (modifications, blocs insérés, plus gros bloc) pour le tableau de la salle et l'export CSV |
| `GET /api/exams/:code/seats/:userId/replay` | Enseignant : modifications de chaque réponse, leur analyse, sorties de page |

## 6 sexies. Bibliothèque de cours

Les enseignants (et les administrateurs) déposent leurs cours en PDF depuis `/enseignant/cours` : titre, auteur, matière. Le serveur extrait le texte de chaque page (`unpdf`) et l'enregistre dans la table `Course` ; le PDF est rangé dans `COURSES_DIR` (par défaut `../data/cours`, **hors du dépôt** : un cours appartient à son auteur). Les étudiants les retrouvent sur `/cours`, rangés par matière, avec une recherche dans le texte (sans tenir compte des majuscules ni des accents) qui ouvre le lecteur à la bonne page.

- **Le bon cours partout** : le tuteur d'un défi utilise le cours de la matière du défi, l'Arène celui de bases de données, et l'étudiant choisit le cours dans le quiz. L'assistant a accès à tous les cours (voir § 6 nonies). Le cours d'une matière est le plus ancien déposé (`courseFor` dans `courses.ts`).
- **Cours dans un défi** : le bouton « Cours » de la page d'un défi ouvre toute la bibliothèque en tiroir (`CourseLibraryDrawer.tsx`) : choix du cours, recherche dans tous les cours, lecture de n'importe quelle page. Il s'ouvre sur le cours de la matière du défi, à la page la plus proche de l'énoncé : `GET /api/challenges/:id` renvoie `course: { id, page }`, calculé par `bestPage` (`courses.ts`) — mots communs entre l'énoncé et chaque diapositive, notions SQL et titre du défi comptant davantage, pages de plan écartées. Le tiroir garde sa page quand on le referme, et une page citée par le tuteur l'y ouvre aussi.
- **Masquer** un cours le retire de tout ce que voit un étudiant (liste, recherche, assistant, quiz, PDF) ; l'enseignant peut encore l'ouvrir pour le vérifier.
- **Pages sans texte** (diapositives en image, PDF scanné) : le dépôt est accepté et l'enseignant est prévenu du nombre de pages concernées ; la recherche et l'assistant ne les voient pas.
- **Anciens cours** : un cours préparé avec `scripts/ingest-course.ts` (`<id>.json` + `<id>.pdf` dans `COURSES_DIR`) est repris en base au démarrage de l'API, rangé en bases de données. Le script reste utilisable, mais l'envoi se fait normalement depuis le site.
- **Fichiers** : `back/src/courses.ts` (mémoire des cours visibles, recherche, plan, citations — sans base ni réseau, testé dans `test/courses.test.ts`), `back/src/courseStore.ts` (lecture en base, reprise des anciens cours, extraction du texte), `back/src/library.ts` (routes).

| Méthode et route | Rôle |
|---|---|
| `GET /api/courses` · `GET /api/courses/search?q=` | Cours visibles · recherche dans leur texte (30 résultats au plus, 2 caractères minimum) |
| `GET /api/courses/:id/outline` · `GET /api/courses/:id/file` | Plan (titres des diapositives) · le PDF |
| `GET /api/courses/manage` | Enseignant : tous les cours, masqués compris |
| `POST /api/courses/upload?title=&author=&subject=` | Enseignant : dépôt, corps = le PDF brut (`Content-Type: application/pdf`, 30 Mo au plus, limite reprise dans nginx) |
| `PATCH /api/courses/:id` · `DELETE /api/courses/:id` | Enseignant : modifier (visible, titre, auteur, matière) · supprimer (avec le PDF) |

## 6 septies. Examens prévus (calendrier)

Le calendrier des examens à venir : DS sur papier, examens sur le site, oraux, rendus de projet. L'étudiant le consulte sur `/calendrier` (menu Examens), et les trois prochains apparaissent sur son accueil. L'enseignant le gère sur `/enseignant/calendrier`, l'administrateur sur `/admin/calendrier`.

- **Deux façons d'ajouter un examen** : l'enseignant l'ajoute directement (validé tout de suite), ou un étudiant le propose pour son groupe ou sa promo. Une proposition reste visible de son seul auteur jusqu'à ce qu'un enseignant la valide (éventuellement après correction) ou la refuse (avec un motif facultatif). Un étudiant a au plus 5 propositions en attente.
- **Visibilité** : un étudiant voit les examens validés de sa promo, ceux de toute la promo et ceux de son groupe. Les examens terminés disparaissent.
- **Droits** : un enseignant gère les examens des promos où il a un groupe (`Group.teacherId`), l'administrateur toutes les promos. Le nom de l'étudiant qui propose n'est montré qu'aux enseignants.
- **Lien avec les examens surveillés** : aucun pour l'instant. Un examen prévu « sur le site » est une entrée du calendrier ; l'enseignant lance l'examen surveillé le jour venu, comme avant.
- **Fichiers** : `back/src/plannedExamLogic.ts` (formulaire, visibilité, droits, sans base ni réseau, testé dans `test/plannedExamLogic.test.ts`), `back/src/plannedExams.ts` (routes), table `PlannedExam`. Front : `components/PlannedExams.tsx` (formulaire et affichage communs), `pages/Calendrier.tsx`, `pages/teacher/ExamensPrevus.tsx`, `components/UpcomingExams.tsx`.

| Méthode et route | Rôle |
|---|---|
| `GET /api/planned-exams` | Étudiant : examens à venir de sa promo et de son groupe, et ses propositions |
| `POST /api/planned-exams` | Étudiant : proposer (`title`, `subject`, `kind`, `startsAt`, `durationMin`, `room`, `program`, `wholePromo`) |
| `GET /api/planned-exams/manage` | Enseignant : promos et groupes gérés, propositions en attente, examens à venir |
| `POST /api/planned-exams/manage` | Enseignant : ajouter un examen validé (mêmes champs, plus `promo` et `groupId`) |
| `PATCH /api/planned-exams/:id` | Enseignant : modifier, `action: 'approve'` pour valider, `action: 'reject'` et `reason` pour refuser |
| `DELETE /api/planned-exams/:id` | Enseignant de la promo, ou l'étudiant pour sa proposition non validée |

## 6 octies. Points faibles et recommandations

La page `/points-faibles` (menu Apprendre → « Mes points faibles ») montre à l'étudiant les notions qu'il maîtrise le moins et, pour chacune, de quoi la retravailler. Son point faible principal est aussi rappelé sur l'accueil.

- **Notions** : pour un défi SQL, celles de la solution de référence (jointure, jointure externe, GROUP BY, HAVING, agrégats, sous-requête, tri, DISTINCT, WHERE ; `sqlNotions`) ; pour un autre défi, sa matière ; pour un quiz, le chapitre du cours d'où vient la question.
- **Traces** : les tentatives sur les défis (entraînement et duels), les réponses des examens terminés, et les réponses aux quiz des 90 derniers jours (table `QuizAnswer`, une ligne par première réponse). Un défi réussi du premier coup compte comme une réussite ; les essais ratés et les indices comptent comme des demi-échecs ; un défi abandonné comme un échec. Une réponse de quiz pèse moitié moins.
- **Maîtrise** : (réussites + 1) / (traces + 2), soit 50 % sans trace. Une notion est un point faible à moins de 45 %, avec au moins 1,5 trace. Les trois plus faibles sont détaillées.
- **Recommandations** : jusqu'à 3 défis publiés de la notion, non réussis, les plus ciblés (le moins d'autres notions) et les plus faciles d'abord ; un quiz déjà réglé sur le bon chapitre (`/quiz?course=…&section=…`) ; la page du cours qui explique la notion (`/cours?course=…&page=…`, trouvée par `bestPage`).
- **Fichiers** : `back/src/weakness.ts` (notions, maîtrise, classement, sans base ni réseau, testé dans `test/weakness.test.ts`), `back/src/weaknesses.ts` (route `GET /api/me/weaknesses`). Front : `pages/PointsFaibles.tsx`, `components/WeakSpot.tsx`.

## 6 nonies. Assistant de cours : tous les cours et fichiers joints

L'assistant (`/assistant`, route `POST /api/chat`) répond en s'appuyant sur un cours de la bibliothèque, dont il reçoit le texte entier et cite les pages (`[p. 74]`).

- **Quel cours** : par défaut « Tous les cours » : à chaque question, le serveur choisit le cours le plus proche (`pickCourse` dans `courses.ts` : mots communs avec les trois meilleures pages de chaque cours, et avec son titre). Une question qui ne désigne aucun cours (« et avec un exemple ? ») garde le cours de la réponse précédente (`lastCourse`). L'étudiant peut aussi imposer un cours dans la liste. Chaque réponse indique « D'après : <cours> », et ses citations ouvrent ce cours. On n'envoie pas tous les cours à la fois au modèle (trop long, et les numéros de page deviendraient ambigus) : une question à cheval sur deux cours n'en utilise qu'un.
- **Fichiers joints** : bouton trombone, glisser-déposer, ou capture collée (Ctrl + V). Au plus 3 par message et 15 Mo en tout : images PNG, JPEG ou WebP (5 Mo, transmises au modèle), PDF (10 Mo, texte extrait ; un PDF scanné est refusé avec un message), code et texte (300 Ko : `.sql`, `.py`, `.js`, `.html`, `.css`, `.java`, `.c`, `.txt`, `.md`, `.csv`, `.json`…). Le texte d'un fichier est coupé à 20 000 caractères et placé entre des balises « DÉBUT / FIN DU FICHIER JOINT » : le modèle le lit comme un contenu, pas comme des consignes. Le type est vérifié sur le contenu (signature des images et des PDF), pas seulement sur le nom.
- **Rien n'est gardé sur le serveur** : le navigateur garde les fichiers en mémoire et les renvoie avec la conversation (questions de suivi), dans la limite de 15 Mo ; après un rechargement de la page, seuls leurs noms restent.
- **Taille des requêtes** : `/api/chat` accepte 24 Mo (lu seulement une fois l'utilisateur identifié, voir `server.ts`), limite reprise dans nginx.
- **Fichiers** : `back/src/attachments.ts` (lecture des fichiers, testé dans `test/attachments.test.ts`), `back/src/chat.ts` (`prepareChat` : messages, fichiers, choix du cours ; testé dans `test/chat.test.ts`), `front/src/pages/Assistant.tsx`.

## 6 decies. Forum

Le forum (`/forum` pour les étudiants, `/enseignant/forum` et `/admin/forum`) sert à poser des questions sur les cours et les défis, et à y répondre.

- **Sujets** : titre (8 à 150 caractères), question en Markdown (blocs de code compris, aperçu avant envoi), matière ou « Général », défi lié (bouton « Question » sur la page d'un défi). Un étudiant peut poster anonymement : les autres étudiants voient « Anonyme », les enseignants voient l'auteur (modération). Un enseignant ne poste jamais anonymement.
- **Réponses** : vote « utile » (un par personne, jamais pour soi) ; l'auteur du sujet ou un enseignant marque la bonne réponse et le sujet devient « Résolu ». Ordre : réponse acceptée, puis les plus utiles, puis les plus anciennes. Les réponses des enseignants sont mises en avant.
- **Liste** : recherche (titre et texte), matière, onglets Tous / Sans réponse / Non résolus / Résolus / Mes sujets / Suivis, tri par activité ou par votes, 20 sujets par page. Les sujets épinglés restent en tête.
- **Suivi** : on suit automatiquement ses sujets et ceux où l'on a répondu (ou avec le bouton « Suivre ») ; les nouvelles réponses d'autres personnes apparaissent dans la cloche de l'étudiant et sont marquées « Nouveau » jusqu'à la lecture.
- **Droits** : chacun modifie ou supprime ses messages ; un auteur ne supprime plus son sujet une fois qu'il a des réponses. Les enseignants et l'administrateur modifient, masquent ou suppriment tout, épinglent et verrouillent les sujets.
- **Signalements** : tout message peut être signalé avec un motif ; l'onglet « Signalements » des enseignants permet de masquer le message ou de classer sans suite. Une réponse masquée perd son statut de réponse acceptée.
- **Limites** : 5 sujets et 30 réponses par personne et par heure. Pas de points pour les réponses acceptées, pour ne pas inciter à publier les solutions des défis.
- **Fichiers** : `back/src/forumLogic.ts` (formulaires, droits, anonymat, ordre des réponses, sans base ni réseau, testé dans `test/forumLogic.test.ts`), `back/src/forum.ts` (routes, notifications), tables `ForumThread`, `ForumPost`, `ForumVote`, `ForumFollow`, `ForumReport`. Front : `pages/forum/` (`Forum`, `ForumNouveau`, `ForumSujet`), `components/forum/ForumShared.tsx`.

| Méthode et route | Rôle |
|---|---|
| `GET /api/forum/threads?filter=&subject=&q=&sort=&page=` · `POST /api/forum/threads` | Liste · nouveau sujet (`title`, `body`, `subject`, `anonymous`, `challengeId`) |
| `GET` · `PATCH` · `DELETE /api/forum/threads/:id` | Sujet avec ses réponses · modifier (enseignant : `locked`, `pinned`, `hidden`) · supprimer |
| `POST /api/forum/threads/:id/posts` · `PATCH` · `DELETE /api/forum/posts/:id` | Répondre · modifier (enseignant : `hidden`) · supprimer |
| `POST /api/forum/threads/:id/accept` | Bonne réponse (`postId`, ou `null` pour retirer) |
| `POST /api/forum/threads/:id/vote` · `POST /api/forum/posts/:id/vote` · `POST /api/forum/threads/:id/follow` | Bascules : vote, suivi |
| `POST /api/forum/report` · `GET /api/forum/reports` · `POST /api/forum/reports/:id/resolve` | Signaler · enseignant : signalements en attente, traitement (`hide` ou `dismiss`) |

## 6 undecies. Espace SAE : simulateur de projet avec un client IA

Après la connexion, étudiants et enseignants arrivent sur `/espace` et choisissent **LevelUPJV** (apprendre) ou l'**espace SAE** (`/sae`). Une page demandée avant la connexion (lien d'arène, d'équipe…) reste prioritaire. On change d'espace depuis le menu du compte (« Changer d'espace »). L'administrateur va directement dans son espace.

- **Enseignant** (`/sae`, `/sae/nouvelle`, `/sae/:id`, `/sae/:id/modifier`) :
  - crée une SAE pour des groupes d'une promo où il a un groupe : sujet en Markdown (montré aux étudiants), nom et fiche secrète du client pour l'IA, dates, taille des équipes, jalons, grille d'évaluation ;
  - écrit le **scénario minuté** : chaque événement (changement d'exigence, incident, message) a une date, un message du client et une consigne cachée que l'IA applique à partir de cette date. Il arrive au même moment pour toutes les équipes : les notes restent comparables ;
  - forme les équipes automatiquement (groupe par groupe, ordre alphabétique, effectifs à un près), puis déplace les étudiants ; publie, dépublie ou archive ;
  - suit chaque équipe : nombre de messages et de commits, dernière activité, **alertes** (aucun message 3 jours après le début, inactive depuis 5 jours, équipe vide, aucun commit une semaine après le début ; le prochain jalon s’affiche une fois en tête de page) ; lit la conversation et ce que le client a retenu, intervient, note sur la grille.
- **Étudiant** (`/sae`, `/sae/equipe/:id`) : ses équipes, le prochain jalon, les nouveaux messages ; dans l'équipe, la messagerie avec le client, le sujet, les jalons et la grille, les membres, et la note une fois la SAE terminée et la grille entièrement remplie. Les nouveaux messages du client arrivent aussi dans la cloche.
- **Client IA** : il reste dans son rôle, ne donne jamais de code, s'appuie sur sa fiche, le sujet, les événements déjà arrivés (jamais ceux à venir), une **mémoire** (décisions, exigences, réponses données) remise à jour par l'IA tous les 8 messages d'étudiants, et les 30 derniers messages. Sans IA disponible, le message de l'étudiant est gardé et un bouton « Relancer » redemande la réponse.
- **Limites** : 40 messages d'étudiants par équipe et par heure, 80 réponses du client par équipe et par jour. Une SAE dont les équipes ont écrit ne se supprime plus (on l'archive) et ses équipes ne se reforment plus automatiquement.
- **Dépôt git par équipe** (onglet « Code ») : la plateforme sert elle-même les dépôts, sans Gitea ni autre service. Adresse : `http://<site>/git/sae-<équipe>.git`, identifiant et mot de passe LevelUPJV.
  - **Droits** : les membres clonent et poussent pendant la SAE, puis lisent seulement une fois la SAE terminée ou archivée ; l'enseignant qui gère la SAE clone et lit, sans pousser ; personne d'autre ne voit le dépôt (réponse 404). Rien tant que la SAE est en préparation. Après 20 mauvais mots de passe en 10 minutes, une adresse attend 10 minutes.
  - **Serveur** : `/git/*` passe par `git http-backend` (protocole « smart » seulement). Les dépôts nus sont dans `REPOS_DIR` (par défaut `data/repos`, hors du dépôt), créés au premier accès, branche `main`, 30 Mo au plus par push. Supprimer une équipe ou la SAE supprime le dépôt ; les équipes ne se reforment plus dès qu'un commit existe.
  - **Après chaque push** : les nouveaux commits sont enregistrés et attribués à un membre (e-mail du compte, sinon nom, sinon celui qui a poussé), avec les lignes ajoutées et supprimées. L'IA relit les changements de chaque branche poussée (10 relectures par équipe et par jour, dépendances et fichiers générés exclus) : points forts, à corriger, pistes, sans réécrire le projet.
  - **Dans la plateforme** : adresse à copier et mode d'emploi, fichiers par branche, contenu d'un fichier, détail d'un commit, part de chaque membre, relectures. Lien direct : `/sae/equipe/<id>#code`.
- **Site en ligne** (onglet « Site ») : chaque push sur `main` met le site de l'équipe en ligne sur le serveur d'hébergement, à l'adresse `http://138.201.250.158/sae-<équipe>/` (pas de nom de domaine). Détails, sécurité et installation : `hosting/README.md`.
  - **Type détecté** : Node.js (`package.json` avec un script `start`, le serveur écoute `process.env.PORT`), PHP 8.4 (un fichier `.php`), sinon statique (`index.html`). Base SQLite par équipe dans `DATABASE_PATH`, conservée. Liens relatifs obligatoires (le site vit sous `/sae-<n>/`).
  - **Ressources** : statique servi par nginx ; PHP et Node dans un conteneur par équipe (256 Mo, ½ processeur), endormi après 15 minutes sans visite et réveillé à la suivante.
  - **Dans la plateforme** : adresse du site, version en ligne, historique des mises en ligne avec leur journal (installation, erreur au démarrage), journal du serveur, bouton « Remettre en ligne » (membres pendant la SAE, enseignant). 20 mises en ligne par équipe et par jour, une à la fois. L'enseignant a un lien « Voir le site » sur chaque équipe. Supprimer une équipe retire son site.
  - **Plateforme ↔ hébergement** : `back/src/saeHosting.ts` envoie `git archive` de `main` à l'agent (`hosting/agent/agent.mjs`), appel signé (HMAC avec date et empreinte du corps, `HOSTING_SECRET` des deux côtés ; `back/src/hostingLogic.ts`, testé dans `test/hosting.test.ts`, et `hosting/agent/siteLogic.mjs`, testé par `node --test hosting/agent/siteLogic.test.mjs`). Sans `HOSTING_*`, l'onglet indique que l'hébergement n'est pas configuré.
- **Alternants** : un sujet différent se fait avec une seconde SAE ciblant leurs groupes. Le calendrier d'alternance viendra ensuite.
- **Fichiers** : `back/src/saeLogic.ts` (formulaire, équipes, phase, événements arrivés, consignes et tours de l'IA, alertes, notes ; testé dans `test/saeLogic.test.ts`), `back/src/sae.ts` (routes, distribution des événements, réponses et mémoire du client, notifications), `back/src/gitLogic.ts` (requêtes git, identifiants, réponse CGI, journal, attribution, part de chacun, droits ; testé dans `test/gitLogic.test.ts`), `back/src/saeGit.ts` (serveur git, suites d'un push, relecture, routes du dépôt). Tables `Sae`, `SaeMilestone`, `SaeEvent`, `SaeTeam`, `SaeTeamMember`, `SaeMessage`, `SaeCommit`, `SaePush`, `SaeDeploy`. Front : `pages/Espace.tsx`, `pages/sae/` (`SaeAccueil`, `SaeEdition`, `SaeSuivi`, `SaeEquipe`), `components/sae/saeShared.tsx`, `components/sae/SaeCode.tsx`, `components/sae/SaeSite.tsx`, `SaeLayout` dans `Layouts.tsx`.

| Méthode et route | Rôle |
|---|---|
| `GET /api/sae/mine` | Étudiant : ses équipes |
| `GET /api/sae/teams/:id` · `POST /api/sae/teams/:id/messages` · `POST /api/sae/teams/:id/reply` | Équipe (étudiant membre ou enseignant) · écrire (réponse du client pour un étudiant) · relancer le client |
| `PATCH /api/sae/teams/:id/grades` | Enseignant : notes par critère et commentaire |
| `GET /api/sae/teams/:id/repo` (`?branch=`) · `…/repo/file?path=&ref=` · `…/repo/commits/:sha` | Dépôt de l'équipe : adresse, branches, fichiers, commits, part de chacun, relectures · contenu d'un fichier (300 Ko) · détail d'un commit |
| `GET` · `POST /git/sae-:équipe.git/…` | Serveur git (clone, pull, push), authentification HTTP Basic |
| `GET /api/sae/teams/:id/site` · `POST …/site/deploy` · `GET …/site/logs` | Site de l'équipe : adresse, version en ligne, mises en ligne · remettre `main` en ligne · journal du serveur PHP/Node |
| `GET` · `POST /api/sae/manage` · `GET` · `PUT` · `DELETE /api/sae/manage/:id` | Enseignant : SAE et promos visables · créer · suivi complet · modifier · supprimer |
| `POST /api/sae/manage/:id/status` | `DRAFT`, `PUBLISHED` (il faut des équipes) ou `ARCHIVED` |
| `POST /api/sae/manage/:id/teams` · `…/teams/new` · `…/teams/move` · `DELETE …/teams/:teamId` | Former les équipes (`size`) · équipe vide · déplacer (`userId`, `teamId` ou `null`) · supprimer une équipe vide |

## 6 quinquies. Personnage (cosmétiques)

Chaque étudiant a un personnage, façon Kahoot : un **skin** (la base), un **chapeau ou casque**, une **tenue** et un **fond** (couleur, puis designs), choisis sur `/personnage` (menu du compte → « Mon personnage »). Il s'affiche dans l'en-tête, sur l'accueil et sur le profil. Une photo de profil, si elle existe, reste affichée tant que l'étudiant ne choisit pas « Afficher mon personnage à la place de ma photo ».

- **Catalogue** : `back/src/cosmeticsCatalog.ts` (sans accès à la base, testé dans `test/cosmetics.test.ts`). Chaque objet a un identifiant, une catégorie, un nom et une condition de déblocage : libre, niveau minimum, ou badge à gagner. Les nouveaux objets se débloquent surtout par niveau ou par badge.
- **Base** : 5 colonnes sur `User` (`skinId`, `hatId`, `outfitId`, `backgroundId`, `showCharacter`). Les identifiants sont enregistrés tels quels : ne jamais renommer un objet déjà en ligne.
- **Apparence** : `front/src/components/Character.tsx` empile quatre couches (fond, tenue, skin, chapeau). Les dessins actuels sont **provisoires** (SVG). Pour utiliser les vrais designs, déposer une image transparente par objet dans `front/public/cosmetics/` et l'ajouter à `IMAGE_LAYERS` (marche à suivre et identifiants dans `front/public/cosmetics/README.md`).
- **Pas de dépense de points** : les objets se débloquent par le niveau ou les badges, pour ne pas faire baisser le classement.

## 7. Conventions

- TypeScript en mode strict ; `npm run build` doit passer avant tout commit.
- Un composant par fichier, nommé en PascalCase ; une page par route dans `pages/`.
- Styles uniquement avec Tailwind ; couleurs via les jetons de la charte.
- Texte de l'interface en français.
- Accessibilité : libellés sur les champs, rôles ARIA sur onglets et interrupteurs, navigation clavier.
- Messages de commit en français.

## 8. Ajouter une page

1. Créer `src/pages/MaPage.tsx` (composant exporté par défaut).
2. Déclarer la route dans `App.tsx`, sous le layout du bon rôle (`StudentLayout`, `TeacherLayout` ou `AdminLayout`).
3. Ajouter un lien dans `studentNav` (`Header.tsx`) ou dans `teacherNav` (`Layouts.tsx`) si besoin.
4. Ajouter la route correspondante dans `back/src/`, lire les données avec `useApi('/chemin')` et placer les types partagés dans `types.ts`.

## 9. Ce qu'il reste à faire

Toutes les pages sont branchées sur l'API et la base. Étapes suivantes :

1. Correction automatique des défis algorithmique et web (conteneurs isolés) : les duels pourront alors couvrir toutes les matières.
2. Socket.IO pour les duels, à la place de la relecture toutes les 2 secondes.
3. Vrais indices IA (aujourd'hui des indices généraux écrits à l'avance).
4. Envoi d'e-mails : invitation, réinitialisation du mot de passe, rappel quotidien.
5. Arène live en amphi (les modèles `Arena*` existent, aucune page ne les utilise encore).
6. Tests automatiques et CI.

## 10. Limites connues

- La correction automatique ne couvre que les défis SQL, et l'exécution SQL n'a pas de délai maximum : une requête volontairement très longue pourrait bloquer le serveur (à durcir avec un processus séparé).
- Pas d'envoi d'e-mails : à la création d'un compte ou à la réinitialisation, l'administrateur reçoit un mot de passe provisoire à transmettre. Pour un mot de passe oublié, la personne fait une demande depuis la page de connexion ; un administrateur la voit dans la page Comptes et lui remet un mot de passe provisoire, qu'elle change ensuite depuis ses paramètres.
- À la création d'un défi, seuls « L'ordre des lignes » et « Tentatives max » sont appliqués ; les réglages anti-triche et IA sont enregistrés mais pas encore utilisés. Les indices sont les mêmes pour tous les défis.
- Les compétences « Conduire un projet » et « Collaborer » restent à 0 % : aucun défi n'y est encore rattaché.
- Un enseignant voit toutes les promotions, pas seulement les siennes.
- Le nom et l'e-mail d'un compte ne se changent que par un administrateur.
- Pas de tests automatiques ni de CI.
- Rendu mobile à vérifier visuellement sur chaque page.
- Examen surveillé : le navigateur ne voit que la page elle-même. Un deuxième appareil (téléphone) ou une fenêtre placée à côté sans jamais quitter l'examen ne sont pas détectés. Recharger la page compte comme une sortie.
