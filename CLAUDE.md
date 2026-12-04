# Jadis FC (titre provisoire)

Jeu web mobile (PWA) de foot entre amis : chaque manager choisit un club réel et n'aligne que des joueurs passés par ce club depuis 60 ans.

Conception détaillée (règles, modèle de données, étapes) : `docs/conception.md`.
**État : étapes 0 à 12 faites (jeu complet jouable, déployé sur le projet Supabase ; front à brancher sur Vercel, voir `docs/deploiement.md`). Brest seul importé et jouable ; données non relues. Seuils de note provisoires. Coachs reportés (pas de données).**

## Utilisateur
Développeur PHP/Laravel, connaît Vue.js et React. Répondre en français ; expliquer brièvement les choix qui sortent de ce périmètre.

## Origine
Dérivé de « Coach de canapé » (`../coach de canape`), qui ne doit **jamais être modifié**. On en reprend l'authentification, les ligues et l'outillage. Mercato, budget et évolution des joueurs sont abandonnés.

## Stack
Vue 3 + Vite + TypeScript, Pinia, Vue Router, Tailwind CSS, Supabase (Postgres, Auth, RLS, Edge Functions, cron), PWA sur Vercel, Vitest. Node 22. Projet Supabase propre à Jadis FC.

## Règles essentielles
- Une ligue = une saison ; 5 humains minimum, 6 à 12 équipes (nombre pair, bot en complément) ; aller-retour ; un club par équipe, plusieurs équipes pouvant avoir le même.
- Note de 1 à 5 étoiles par joueur et par club (65 % attachement au club, 35 % niveau) ; légende = 4 ou 5.
- Lundi : tirage d'un groupe de 16 (2 gardiens), répartition variable ; total d'étoiles variable mais identique pour la ligue.
- Un protégé par ligne au maximum, compté dans le total ; exclusif entre équipes du même club (priorité au moins bien classé).
- Carte mystère : un échange par semaine (mardi → coup d'envoi) d'un joueur non protégé contre un inconnu de la même ligne, tiré au lundi et caché (§6 bis).
- Samedi 21 h : match. Sans composition, onze et placement aléatoires.
- Résumés de match humoristiques (on rit du jeu, pas de la personne des joueurs).
- Quiz quotidien sur le club : +0,5 % / −0,25 % / rien.

## Façon de travailler
- Ne pas utiliser les skills `superpowers:*` (trop coûteux en tokens).
- Étapes courtes, dans l'ordre de la conception. À chaque étape : annoncer, faire, donner les commandes de test. Un commit par étape terminée.

## Conventions
- Logique métier dans `supabase/functions/_shared/game/` : TypeScript pur, sans dépendance à l'UI, à Supabase ni à Deno ; imports relatifs avec extension `.ts` ; hasard par graine injectée.
- Moteur et tirage testés avec Vitest.
- Serveur autoritaire : le client ne modifie pas l'état du jeu directement (RPC ou Edge Functions). RLS sur toute table.
- Changements de base uniquement par migrations.
- Identifiants de code en anglais, interface en français.
- Aucune clé ni secret dans le code : `.env` (ignoré par git) et `.env.example`. Jamais de clé service dans une variable `VITE_*`.
- Photos réelles des joueurs sur les cartes (silhouette à défaut), de préférence depuis Wikimedia Commons avec auteur et licence. Logos de clubs : le logo actuel vient de Wikipédia (souvent non libre, voulu par l'utilisateur), les anciens de Wikimedia Commons (libres, avec auteur et licence) ; le manager choisit parmi ceux de son club.
- Interface : mobile d'abord ; charte graphique dans `docs/conception.md`.
- Version ordinateur : mêmes pages, mise en page adaptée par les variantes Tailwind `md:` (rail d'icônes, ≥ 768 px) et `lg:` (menu latéral, contenu ≤ 1200 px, ≥ 1024 px) ; le mobile (< 768 px) ne change pas. Maquettes : `docs/maquettes/desktop.html`.

## Commandes
Node 22 (`.nvmrc`). Base : projet Supabase cloud (pas de Docker).
- `npm run import -- <club> <fichier.csv> [--dry-run]` (exemple fictif dans `docs/exemples/`, à ne pas importer dans la base ; fichiers réels dans `data/`, ignoré par git)
- `npm run wikidata -- <club>` prépare `data/<club>.csv`, 180 joueurs au plus (`--max=` ; n'écrase pas un fichier existant sans `--force`)
- `npm run tick [-- --now=<date ISO>]` fait ce qui est dû (tirages, matchs) sur le projet de `.env` ; la même logique tourne dans l'Edge Function `tick` (cron)
- Un club n'est proposé qu'une fois marqué `playable` (l'import le fait quand il n'y a aucun manque)
- `npm run simulate [-- --n=4000]` imprime l'équilibre du moteur (§12) ; paramètres dans `_shared/game/engine/params.ts`
- `npm run logos -- <club|all> [--dry-run]` télécharge les logos dans `public/logos/<club>/` et les enregistre (`club_logos`) ; relançable
- `npm run logos -- <club> --dir=<dossier> --source=<url>` ajoute des anciens logos téléchargés à la main (fichiers `1985-1996.png`, `1996-.png`, `-1985.png`)
- `npm run quiz -- <club> [--dry-run]` génère les questions du quiz depuis la base (+ `data/quiz-<club>.json` écrit à la main, optionnel)
- `npm run db:functions` déploie les Edge Functions `tick` et `advance` · `npm run cron` planifie `tick` toutes les 5 minutes (voir `docs/deploiement.md`)
- `npm run dev` · `npm run build` · `npm run typecheck`
- Le Node système est en 20 ; le paquet `node@22` du projet sert aux scripts npm. Pour (ré)installer les dépendances : `PATH="$PWD/node_modules/node/bin:$PATH" npm install` (sinon les binaires natifs de Vite sont ignorés).
- `npm test` (unitaires + base PGlite) · `npm run test:rls` (intégration, utilise `.env`)
- `npm run db:push` (migrations) · `npm run db:types` (types TypeScript)
- Ces deux scripts visent le projet de `.env`. Ne jamais lancer `supabase db push`, `db pull` ou `migration repair` en choisissant un projet à la main : le compte CLI contient ceux d'autres applications (`dnf-*`).

## Corriger les données d'un club
- **La relecture et la correction des CSV sont faites à la main par l'utilisateur. Claude ne modifie jamais `data/*.csv` (ni ne relance `wikidata`, `import` ou `logos` dessus) sauf demande explicite.**
- Fichier à éditer : `data/<club>.csv` (lu par `npm run import`). Colonnes : identité/poste (`name`, `birth_date`, `position`, `secondary_positions`), passage au club (`start_year`, `end_year`, `appearances`, `goals`), niveau (`international_caps`, `top_flight_appearances`, `best_level`, `career_appearances`, `career_goals`), note (`stars_override` prime sur `computed_stars`), `trait`, photo (`photo_url`, `photo_author`, `photo_license`), `to_check` (champs douteux).
- Fichiers d'aide, lecture seule : `data/<club>-desaccords.csv` (Wikidata ≠ Wikipédia, valeur retenue en `kept`), `data/<club>-ecartes.csv` (joueurs écartés ; recopier la ligne dans `<club>.csv` pour réintégrer), `data/<club>-incomplets.csv` (année d'arrivée inconnue ; à ajouter à la main dans `<club>.csv`, lien Wikidata fourni).
- Appliquer : `npm run import -- <club> data/<club>.csv --dry-run`, puis sans `--dry-run`.
- Ne jamais relancer `npm run wikidata -- <club> --force` après une correction manuelle (écrase le fichier).
- Logos : `data/logos-<club>/`, fichiers par époque, puis `npm run logos -- <club> --dir=... --source=...`.
