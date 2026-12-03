import { createRouter, createWebHistory } from 'vue-router'
import { safeRedirect } from '@/lib/redirect'
import { useAuthStore } from '@/stores/auth'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/connexion',
      name: 'login',
      component: () => import('@/features/auth/LoginView.vue'),
      meta: { guestOnly: true },
    },
    {
      path: '/inscription',
      name: 'register',
      component: () => import('@/features/auth/RegisterView.vue'),
      meta: { guestOnly: true },
    },
    {
      path: '/',
      component: () => import('@/features/shell/AppShell.vue'),
      children: [
        { path: '/', name: 'home', component: () => import('@/features/home/HomeView.vue') },
        {
          path: '/ligues/nouvelle',
          name: 'league-create',
          component: () => import('@/features/league/LeagueCreateView.vue'),
        },
        {
          path: '/rejoindre',
          name: 'league-join',
          component: () => import('@/features/league/LeagueJoinView.vue'),
        },
        {
          path: '/ligues/:id',
          name: 'league',
          component: () => import('@/features/league/LeagueView.vue'),
          props: true,
        },
        {
          path: '/ligues/:id/groupe',
          name: 'squad',
          component: () => import('@/features/squad/SquadView.vue'),
          props: true,
        },
        {
          path: '/ligues/:id/logo',
          name: 'team-logo',
          component: () => import('@/features/squad/TeamLogoView.vue'),
          props: true,
        },
        {
          path: '/ligues/:id/composition',
          name: 'lineup',
          component: () => import('@/features/squad/LineupView.vue'),
          props: true,
        },
        {
          path: '/ligues/:id/calendrier',
          name: 'schedule',
          component: () => import('@/features/match/ScheduleView.vue'),
          props: true,
        },
        {
          path: '/ligues/:id/matchs/:matchId',
          name: 'match',
          component: () => import('@/features/match/MatchView.vue'),
          props: true,
        },
        {
          path: '/ligues/:id/stats',
          name: 'stats',
          component: () => import('@/features/league/StatsView.vue'),
          props: true,
        },
        {
          path: '/ligues/:id/objectifs',
          name: 'objectives',
          component: () => import('@/features/league/ObjectivesView.vue'),
          props: true,
        },
        {
          path: '/ligues/:id/entrainement',
          name: 'training',
          component: () => import('@/features/squad/TrainingView.vue'),
          props: true,
        },
        {
          path: '/ligues/:id/quiz',
          name: 'quiz',
          component: () => import('@/features/quiz/QuizView.vue'),
          props: true,
        },
        { path: '/album', name: 'album', component: () => import('@/features/album/AlbumView.vue') },
        { path: '/moi/ligues', name: 'my-leagues', component: () => import('@/features/home/MyLeaguesView.vue') },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

// Confort d'interface seulement : la sécurité réelle vient des règles RLS.
router.beforeEach(async (to) => {
  const auth = useAuthStore()
  await auth.init()
  if (to.meta.guestOnly) return auth.isAuthenticated ? safeRedirect(to.query.redirect) : true
  if (auth.isAuthenticated) return true
  // On retient la destination (lien d'invitation) pour y revenir après connexion.
  return { name: 'login', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }
})
