# Déploiement (étape 12)

Tout ce qui touche Supabase vise le projet de `.env` (voir `scripts/db.ts`). Ne jamais choisir un projet à la main.

## Déjà en place sur le projet Supabase

| Élément | Commande | Rôle |
|---|---|---|
| Migrations | `npm run db:push` | Tables, RLS, fonctions du jeu |
| Edge Functions | `npm run db:functions` | `tick` (cron, sans connexion, secret partagé) et `advance` (mode test, exige une connexion) |
| Cron | `npm run cron` | Planifie `tick` toutes les 5 minutes (pg_cron + pg_net) ; le secret est généré dans le vault de la base |
| Club jouable | `npm run import -- brest data/brest.csv` | Marque le club `playable` quand l'import ne signale aucun manque |
| Questions du quiz | `npm run quiz -- brest` | Génère les questions depuis les données du club |

Les trois dernières commandes sont relançables sans risque.

## Vercel (le front)

1. Importer le dépôt. Le framework Vite est détecté ; `vercel.json` gère le repli SPA et le cache du service worker.
2. Variables d'environnement du projet Vercel : `VITE_SUPABASE_URL` et `VITE_SUPABASE_PUBLISHABLE_KEY`. **Jamais** la clé secrète.
3. Supabase > Authentication > URL Configuration : ajouter l'URL Vercel dans « Site URL » et « Redirect URLs ».
4. Ouvrir l'URL sur mobile : « Ajouter à l'écran d'accueil » installe la PWA.

## Tester le jeu entre amis sans attendre le samedi

Dans la ligue (créateur uniquement) : « Mode test » puis « Avancer ». Chaque appui joue le prochain match, ou fait le prochain tirage. La saison réelle suit sinon le calendrier : tirage le lundi à 8 h, match le samedi à 21 h (Europe/Paris).

En local : `npm run tick -- --now=2026-12-12T21:05:00+01:00` fait tout ce qui est dû à cette date, pour toutes les ligues du projet.

## Si le cron ne démarre pas

`npm run cron` active pg_cron et pg_net. Si Supabase refuse, les activer dans Database > Extensions, puis relancer la commande. Les exécutions se lisent dans la table `cron.job_run_details`.
