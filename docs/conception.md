# Jadis FC (titre provisoire) — conception V1

**Statut : validée.** Les coefficients restent à calibrer par les tests.

## 1. Intention

Jeu web mobile (PWA) de foot entre amis. Chaque manager choisit un club réel et ne peut aligner que des joueurs passés par ce club au cours des 60 dernières années. Chaque semaine, un tirage donne un nouveau groupe : à lui de s'adapter.

Pas de mercato, de budget ni d'évolution des notes. Les cartes montrent la photo réelle du joueur (silhouette à défaut). Logos de clubs : le logo actuel (Wikipédia, souvent non libre) et les anciens (Wikimedia Commons, libres) ; chaque manager choisit celui qu'il veut parmi ceux de son club. Pastille de couleurs si aucun logo.

## 2. Ligue et saison

- **Une ligue = une saison.** Ligue privée rejointe par code d'invitation.
- 5 managers humains au minimum, 12 équipes au maximum, complétées par un bot jusqu'à un nombre pair (donc 6, 8, 10 ou 12 équipes).
- Plusieurs équipes d'une ligue peuvent choisir le même club ; elles puisent dans les mêmes joueurs (exclusivités au §6).
- On choisit son club dans le salon, après avoir créé ou rejoint la ligue ; on peut en changer jusqu'au lancement. Il faut que chaque manager en ait un pour lancer.
- Le bot reçoit au lancement un club au hasard, de préférence un que personne n'a pris.
- Matchs aller-retour : 10, 14, 18 ou 22 semaines.
- Le créateur lance la saison ; plus personne ne rejoint ensuite.
- On peut changer de club d'une ligue à l'autre, jamais pendant.
- Classement : victoire 3, nul 1, défaite 0. Départage : différence de buts, buts marqués, nom d'équipe.

| Appartient à l'utilisateur (conservé) | Appartient à la ligue (repart de zéro) |
|---|---|
| Palmarès | Classement, club choisi |
| Album | Protégés, forme, objectifs |
| Légendes acquises | Entraînements, quiz de la semaine |

## 3. La semaine (temps réel, Europe/Paris)

| Moment | Événement |
|---|---|
| Lundi (8 h) | Nouveau tirage |
| Jusqu'à samedi 21 h | Protégés, formation, onze, style, entraînement |
| Mardi 0 h → samedi 21 h | Carte mystère (un échange, §6 bis) |
| Chaque jour | Une question sur son club |
| Samedi 21 h | Match |

**Composition absente au coup d'envoi :** onze et placement tirés au hasard dans le groupe. Un gardien peut se retrouver devant. Formation et style tirés au hasard aussi.

## 4. Joueurs et notes

- Un joueur a **une note de 1 à 5 étoiles par club**, mêlant ce qu'il a donné au club et son niveau. Un fidèle modeste peut dépasser une star de passage. La même note sert dans les matchs.
- Le passage au club donne le droit de l'aligner et pèse dans la note : période, matchs, buts, division. Il sert aussi au quiz, aux traits et aux objectifs.
- Éligibilité : passage terminé il y a 60 ans au plus.
- Une même personne passée par plusieurs clubs est une seule fiche (nom + date de naissance).
- **Légende : 4 ou 5 étoiles.**
- Postes : GB, DD, DC, DG, MIL, AIL, BU, avec postes secondaires. Lignes : gardien (GB), défense (DD, DC, DG), milieu (MIL), attaque (AIL, BU).
- Trait optionnel (buteur, mur, capitaine…) avec un petit effet dans le moteur.

### Formule de note

Score de 0 à 100 = **65 % d'attachement au club + 35 % de niveau**, converti en étoiles : 2 dès 22 points, 3 dès 38, 4 dès 63, 5 dès 75.

- **Attachement** : matchs au club (70 %, maximum à 150) et saisons (30 %, maximum à 6). Matchs inconnus : seules les saisons comptent, et l'attachement plafonne à 70.
- **Niveau** (toute la carrière) : sélections (30 points), matchs dans l'élite (25), meilleur niveau de club atteint (35), buts rapportés au poste (10, ignorés pour un gardien).
- Une note forcée, propre à un club, remplace le résultat.

Coefficients et seuils provisoires, réglés sur les données de Brest non encore relues (`_shared/game/rating/`).

## 5. Tirage hebdomadaire

- **Groupe de 16 joueurs** : 2 gardiens et 14 joueurs de champ.
- **Répartition variable** d'une semaine et d'un manager à l'autre (semaine « béton », « feu », « milieu »). La qualité varie aussi par ligne.
- Minimums garantis : 4 défenseurs dont 1 DD, 1 DG et 2 DC, 3 milieux, 3 attaquants dont 1 BU et 2 AIL (le 4-3-3 est toujours jouable).
- Places libres : chaque ligne (défense, milieu, attaque) pèse autant, quel que soit son nombre de postes ; la semaine type triple le poids de sa ligne.
- **Message de la semaine** : selon le groupe obtenu (beaucoup de défenseurs, d'attaquants ou de milieux), un message l'annonce avec une formation conseillée (« Cette semaine, va falloir jouer béton »).
- **Total d'étoiles variable d'une semaine à l'autre, identique pour toute la ligue** (entre 34 et 46 sur 16 joueurs). Le total est atteint exactement.
- 2 légendes au maximum par groupe, protégés compris.
- Les légendes peuvent sortir dès la première semaine. La probabilité d'en tirer une est la même pour tous les clubs : on tire d'abord « une légende ? », puis laquelle.
- Le tirage est reproductible (graine enregistrée) et fait par le serveur.
- **Pochette** : sur l'accueil, le groupe se découvre comme un paquet de vignettes qu'on ouvre (du moins bien noté aux légendes, puis podium des trois meilleurs). Mode auto par défaut ; toucher une vignette met en pause. L'ouverture est retenue en base (`team_weeks.pack_opened_at`, RPC `open_pack`) : elle ne se rejoue pas sur un autre appareil.

Chaque club doit avoir assez de joueurs par poste et par note pour remplir un groupe. L'import signale les manques. Si un club ne peut pas atteindre le total, il n'est pas proposé.

### Coachs

- Chaque tirage propose 2 coachs passés par le club ; le manager en choisit un.
- Chaque coach a un style préféré : +3 % si l'équipe le joue, sans malus sinon.
- Ils ne comptent ni dans les 16 joueurs ni dans le total d'étoiles. Sans choix, tirage au sort.
- Données : tables `coaches` et `coach_stints`, import CSV séparé.

## 6. Protégés

- Jusqu'à 4, **un par ligne**, gardés d'un tirage au suivant.
- Ils comptent dans le groupe de 16 et dans le total d'étoiles.
- Choisis avant le tirage du lundi, parmi le groupe de la semaine en cours. Sans choix, aucun protégé.

### Entre équipes du même club

- Un joueur non protégé peut sortir chez plusieurs managers la même semaine.
- **Un protégé est exclusif** : les autres équipes du même club ne peuvent pas le tirer.
- Si plusieurs managers veulent protéger le même joueur, **le moins bien classé** l'emporte (tirage au sort la première semaine) ; les autres n'ont pas de protégé sur cette ligne.
- Les choix restent privés jusqu'au tirage.

## 6 bis. Carte mystère

- **Une fois par semaine**, du mardi 0 h au coup d'envoi du samedi (dès le tirage en mode test), le manager échange un joueur de son groupe contre une carte mystère : un joueur inconnu de **la même ligne** (gardien, défense, milieu, attaque).
- **Issues** : 25 % mieux noté, 45 % autant d'étoiles, 30 % moins bien. Une issue impossible (rien de mieux qu'un 5★) est retirée, les autres gardent leurs proportions. Dans « mieux », chaque joueur pèse autant : une légende reste un gros lot. Un joueur du même poste pèse trois fois plus qu'un autre de la ligne.
- **Pas d'échange d'un protégé.** Le joueur reçu n'est pas protégé ; il peut être gardé pour le tirage suivant comme tout joueur du groupe. Le joueur donné perd sa place de protégé pour le tirage suivant s'il l'avait.
- **Candidats** : joueurs éligibles du club, hors groupe de l'équipe et hors protégés des autres équipes du même club (un joueur non protégé peut être dans deux groupes, §6).
- **Tiré au tirage du lundi, révélé à l'échange** : pour chaque carte non protégée d'un manager, le serveur tire son résultat avec la graine de la semaine (`_shared/game/mystery`) et le garde caché (`mystery_cards`, aucune lecture client). L'échange (`open_mystery_card`) ne fait que l'appliquer : résultat immédiat, impossible à relancer. Les bots n'en ont pas.
- **Effets** : le joueur reçu prend la carte du joueur donné dans le groupe, sa place dans le onze et dans les remplacements programmés ; il entre dans l'album. L'échange (`mystery_swaps`) reste privé jusqu'au match, comme le groupe.
- **Animation** : plein écran, façon carte à collectionner : la carte du joueur donné s'envole, la carte mystère tremble avec une lueur à la couleur de l'issue (or légende, turquoise mieux, blanc pareil, gris moins bien), puis se retourne (`src/features/squad/MysteryReveal.vue`).

## 7. Forme

La forme dépend du nombre de semaines de suite comme titulaire.

| Semaine consécutive | Effet |
|---|---|
| 1re | 0 |
| 2e | +2 % |
| 3e | +3 % |
| 4e | −2 % |
| 5e et au-delà | −4 % |

Une semaine sur le banc fait reculer d'un cran. Un joueur sorti du groupe repart à zéro.

## 8. Légendes acquises

- Une légende protégée jusqu'à totaliser 4 semaines de suite dans le groupe est acquise.
- Elle peut être rappelée comme protégé de sa ligne : jamais deux légendes acquises sur la même ligne, et elle compte dans le total.
- Elle reste utilisable dans les ligues suivantes, avec le même club.
- Une légende acquise rappelée est exclusive comme tout protégé. Si plusieurs managers d'une ligue l'ont acquise, personne ne l'a d'office : elle se dispute selon la règle du §6.

## 9. Objectifs et album

- Un objectif rempli augmente la chance de tirer une légende à un poste donné.
- Certains objectifs doivent être accessibles aux mal classés, pour éviter l'effet boule de neige.
- Premiers objectifs : 2 clean sheets (gardien) ; 8 buts marqués (attaque) ; 3 défaites de suite (défense) ; 10 bonnes réponses au quiz (milieu).
- Album : chaque joueur tiré y entre, avec le club et la date de première apparition.

## 10. Composition et match

- Formations : 4-3-3, 4-4-2, 3-5-2, 5-3-2, 4-5-1. Chacune renforce une ligne au détriment d'une autre.
- Styles : pressing haut > possession > bloc bas > contre-attaque > pressing haut (« > » : avantage sur).
- Hors poste : malus. Joueur de champ dans les buts, ou gardien dans le champ : malus très lourd.
- **Remplacements : 5 au plus par match**, programmés avant le coup d'envoi avec la composition. Chaque règle = un titulaire sortant, un remplaçant (le reste du groupe) qui prend sa place, un scénario : *à la minute X* (exacte) ou, dès la minute X, *si je perds / si c'est nul / si je mène*. Évalué minute par minute d'après le score ; une règle impossible (joueur déjà sorti…) est ignorée. Un entrant arrive frais (la fatigue de fin de match se calcule par joueur). Les robots n'en font pas ; la composition au hasard non plus. Le résumé raconte chaque changement ; les remplacements joués sont dans `matches.stats.substitutions`. Le remplaçant garde la forme « banc ».
- **Blessures** : chaque équipe a 12 % de chances qu'un titulaire de champ (pas le gardien) se blesse, à une minute tirée au hasard (générateur séparé : le reste du match ne change pas). Entre alors, dans l'ordre : l'entrant d'une règle « si le joueur sorti se blesse », ou d'une règle prévue pour ce joueur ; sinon le meilleur remplaçant au poste (en ménageant ceux prévus ailleurs). Un changement forcé compte dans les 5 ; s'il n'en reste plus, le blessé reste sur le terrain, très diminué (forme −60 %). Blessure limitée au match, sans suite la semaine suivante.
- Moteur : force par ligne (étoiles, poste, forme), style, entraînement, quiz, avantage du terrain, hasard contrôlé. Événements minute par minute, score, statistiques. Même graine, même résultat.
- **Actions et notes des joueurs** : en plus des tirs, le moteur tire (générateur séparé, le score ne change pas) des tacles, interceptions, dégagements, tirs contrés et passes clés, surtout pour défenseurs et milieux. `game/performance/performance.ts` en tire, pour chaque joueur ayant joué, minutes, buts, passes, arrêts, buts encaissés, « sans but encaissé » et une **note sur 10** (base 5,8, bornée 3–10, barème `RATING`, provisoire) ; l'homme du match a la meilleure note. Tout est enregistré dans `match_player_stats` (une ligne par match, équipe et joueur) ; la fonction `league_player_stats` cumule la saison. L'écran *Stats* (Ma ligue) en tire les classements de la ligue ou de son équipe : meilleur buteur, passeur, mieux noté, homme du match, gardien, mur défensif, faiseur de jeu. Les matchs joués avant cette fonction n'ont pas de notes.
- La composition adverse n'est visible qu'après le coup d'envoi.
- **Résumés de match au ton humoristique** : textes en français tirés d'un catalogue de modèles selon les événements (hors poste, gardien devant, légende fatiguée…), choisis par la graine du match. On se moque des situations de jeu, jamais de la personne des joueurs, qui sont réels.

### Entraînement

Un axe par semaine (défense, milieu, attaque, condition physique). Chaque choix ajoute des niveaux collectifs (sur 100) qui pèsent dans la simulation ; la condition physique atténue la fatigue.

## 11. Quiz quotidien

| Réponse | Effet sur le prochain match |
|---|---|
| Bonne | +0,5 % |
| Mauvaise | −0,25 % |
| Aucune | rien |

- Les effets s'additionnent sur la semaine, puis repartent à zéro.
- La question du samedi après 21 h et celle du dimanche comptent pour le match suivant.
- Un seul essai, 20 secondes, correction par le serveur. La bonne réponse n'est jamais envoyée avant.
- 4 choix par question. Les bots répondent au hasard avec un taux de réussite fixé.
- Contenu par club : une partie générée depuis les données, le reste écrit à la main (jusqu'à 154 questions pour une saison de 22 semaines).

## 12. Équilibre : cibles testées par simulation

- À force égale, aucune formation, aucun style et aucune répartition des étoiles ne domine.
- De meilleurs choix ajoutent environ 10 à 15 points de probabilité de victoire, sans la garantir.
- Moyenne de 2,4 à 3,0 buts par match.
- Une composition au hasard est nettement désavantagée.

## Charte graphique

Album de vignettes, soir de match. Fond bleu nuit `#10233f`, action turquoise `#35d0ba`, récompenses jaune `#ffc93c`, terrain vert, texte `#fff8ec`. Titres Big Shoulders Display, texte Inter. Légendes en vignettes dorées. Pas de rouge.

## 13. Architecture

Reprise de Coach de canapé : Vue 3, Vite, TypeScript, Pinia, Vue Router, Tailwind CSS, Supabase (Postgres, Auth, RLS, Edge Functions, cron), Vitest, Vercel.

- Serveur autoritaire : le client lit (RLS) et n'écrit que par RPC ou Edge Functions.
- Logique métier en TypeScript pur dans `supabase/functions/_shared/game/` (`rating/`, `draw/`, `form/`, `engine/`, `schedule/`, `quiz/`).
- `pg_cron` déclenche le tirage et les matchs ; chaque traitement est idempotent.

## 14. Modèle de données

| Table | Contenu principal | Contraintes et accès |
|---|---|---|
| `match_player_stats` | note et statistiques d'un joueur dans un match (clé : match, équipe, joueur) | lecture : membres de la ligue ; écriture : serveur |
| `profiles` | pseudo | repris tel quel |
| `clubs` | nom, couleurs | lecture pour tout connecté |
| `players` | personne : nom, date de naissance, postes, données de carrière, trait | unique (nom, date de naissance) |
| `club_ratings` | joueur, club, note calculée, note forcée | une note par joueur et par club |
| `club_stints` | joueur, club, début, fin, matchs, buts, division | plusieurs passages possibles |
| `leagues` | nom, code, statut (`lobby`, `season`, `finished`), réglages | |
| `teams` | ligue, manager, club, bot | un manager par ligue |
| `weeks` | ligue, numéro, total d'étoiles, graine, échéance | |
| `squad_cards` | semaine, équipe, joueur, protégé, semaines consécutives | visible par son manager avant le match |
| `protections` | choix pour le tirage suivant | privé |
| `lineups` | semaine, équipe, formation, style, titulaires | privé avant le match |
| `trainings`, `training_levels` | choix hebdomadaire et niveaux | |
| `matches`, `match_events` | calendrier, score, statistiques, graine, entrées figées | membres de la ligue |
| `quiz_questions`, `quiz_answers` | questions par club, réponses | bonne réponse illisible par le client |
| `objective_progress` | avancement par équipe | |
| `album_entries`, `acquired_legends`, `honours` | liés à l'utilisateur et au club | conservés entre les ligues |

Classement : vue calculée depuis `matches`.

## 15. Import CSV (club par club)

Un fichier par club, relançable sans doublon. Colonnes :

`name, birth_date, position, secondary_positions, start_year, end_year, appearances, goals, division, international_caps, top_flight_appearances, best_level, career_appearances, career_goals, trait, stars_override`

- Une ligne par passage au club (`end_year` vide : joueur toujours au club).
- `best_level` : meilleur niveau de club atteint, de 1 à 5.
- `appearances`, `goals` et `division` décrivent le passage au club ; `career_appearances` et `career_goals` toute la carrière en club (la note ne dépend ainsi pas des clubs déjà importés).
- Les données doivent venir d'une source qui autorise leur réutilisation.
- Colonnes facultatives : `photo_url, photo_author, photo_license`. Séparateur `,` ou `;` ; postes secondaires séparés par `|`.
- Une seule erreur annule tout l'import. Les lignes d'un même joueur doivent avoir la même fiche.
- Une case `trait`, `stars_override` ou photo vide conserve la valeur en base. Les passages absents du fichier sont signalés, pas supprimés.
- Manques calculés sur le poste principal des joueurs éligibles. Le blocage des clubs incomplets viendra avec le tirage (étape 5).
- Sources retenues, via un script qui prépare le CSV : Wikidata (CC0), Wikipédia en français (CC BY-SA : source à citer dans l'application) pour les matchs au club, les sélections et les postes, Wikimedia Commons pour les photos.
- **180 joueurs au plus par club** : toutes les légendes et les joueurs de haut niveau de passage, puis les autres en gardant des postes et des notes variés. Les écartés sont listés à part.
- Wikipédia remplit les trous. En cas de désaccord, la valeur Wikidata est gardée, sauf si Wikipédia compte au moins 50 % et 20 matchs de plus au club (compte Wikidata incomplet). Chaque écart est signalé. Les valeurs estimées (`to_check` : poste, matchs dans l'élite, meilleur niveau, etc.) sont à relire à la main. Les matchs recensés portent souvent sur le seul championnat.
- Brest d'abord. Il faudra d'autres clubs avant une vraie ligue (un par équipe).

## 16. Droits

Noms et photos réels : la question des droits est mise de côté tant que le jeu reste privé, à reprendre avant toute ouverture publique. Photos prises de préférence sur Wikimedia Commons, avec auteur et licence enregistrés.

## 17. Étapes (un commit chacune)

| # | Étape | Terminé quand |
|---|---|---|
| 0 | Conception et `CLAUDE.md` | règles validées |
| 1 | Socle repris de Coach de canapé, authentification | tests verts, connexion sur un vrai Supabase |
| 2 | Clubs et ligues | ligue créée, rejointe et lancée avec un club par équipe |
| 3 | Modèle historique et formule de note | notes testées, surcharge possible |
| 4 | Import CSV | Brest importé, manques signalés |
| 5 | Tirage, protégés, cartes joueur | groupes valides, total exact, rareté testée |
| 6 | Composition et forme | onze enregistré, malus visibles |
| 7 | Moteur de match | cibles du §12 vérifiées |
| 8 | Bots, calendrier, classement | une semaine complète automatique |
| 9 | Objectifs, album, légendes acquises | une légende débloquée puis acquise |
| 10 | Entraînements | l'axe choisi pèse dans la simulation |
| 11 | Quiz quotidien | bonus et malus appliqués au match |
| 12 | Déploiement | PWA installable |

Le moteur, les cartes, les bots, l'entraînement et le quiz sont à créer : Coach de canapé ne contient que l'authentification, les ligues et les invitations.

## 18. État d'avancement et écarts avec la conception

Toutes les étapes 0 à 12 sont faites. Écarts et choix faits en route :

- **Coachs reportés** : pas de données (tables `coaches` et `coach_stints` créées, vides). Le tirage ne propose pas encore de coach.
- **Choix du maillot : en attente.** L'utilisateur collecte les vrais maillots (licences assumées). Prévu ensuite : fichiers par époque comme les anciens logos (`1985-1996.png`, `1996-.png`, `-1985.png`) dans `public/maillots/<club>/`, table `club_kits` calquée sur `club_logos` (auteur/source facultatifs), script `npm run maillots` calqué sur `logos`, choix du manager parmi ceux de son club. À faire après la relecture des données et le branchement Vercel.
- **Clubs jouables** : un club n'est proposé au choix, et au bot, que si son import ne signale aucun manque (colonne `clubs.playable`). Seul Brest l'est pour l'instant.
- **Mode test** : le créateur d'une ligue peut faire avancer le calendrier pour essayer le jeu (RPC `advance_league`, Edge Function `advance`). Activé dans le salon, il permet aussi de lancer la saison avec un seul manager : des bots complètent jusqu'à 6 équipes (migration `test_mode_bots`).
- **Tirage** : les protégés sont gardés d'une semaine à l'autre ; en cas de total impossible avec eux, l'équipe est tirée sans protégé (signalé dans le rapport du traitement).
- **Objectifs** : un objectif rempli donne 20 % de chance d'une légende supplémentaire à sa ligne, à chaque tirage de la saison.
- **Moteur** : paramètres dans `_shared/game/engine/params.ts` ; `npm run simulate` imprime l'équilibre, et `tests/unit/engine.test.ts` en fixe les bornes (§12).
- **Quiz** : questions générées depuis les données (poste, arrivée, naissance, gardien) ; 164 pour Brest.
- **Carte mystère** (ajout, §6 bis) : un échange par semaine contre un joueur inconnu de la même ligne ; disponible à partir du premier tirage qui suit la migration `mystery_card`.
- **Pochette du tirage** (ajout) : animation d'ouverture du groupe sur l'accueil (`src/features/home/PackOpening.vue`, ordre et rythme dans `src/lib/pack.ts`).
- **Ralenti des buts** (ajout) : dans la rediffusion du match, chaque but est rejoué au ralenti après la célébration (dernières secondes de l'action, ×0,45, temps réel), avec un bouton « Passer » ; bouton 🎬 pour couper les ralentis (`src/lib/replay.ts`, `PitchReplay.vue`).
- **Données** : `data/brest.csv` n'a pas été relu à la main (valeurs `to_check`), acceptable pour tester le jeu, pas pour l'équilibre fin.

