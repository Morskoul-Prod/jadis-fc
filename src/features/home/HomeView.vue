<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { LEAGUE_STATUS_LABELS } from '@/lib/leagueRules'
import { formatMatchDate, type MySquad } from '@/lib/squad'
import { fetchWeeks } from '@/services/matches'
import { fetchHonours } from '@/services/progress'
import { fetchQuiz, type QuizState } from '@/services/quiz'
import { fetchMySquad } from '@/services/squad'
import { useAuthStore } from '@/stores/auth'
import { useLeagueStore } from '@/stores/league'

const auth = useAuthStore()
const leagues = useLeagueStore()
const honours = ref<Awaited<ReturnType<typeof fetchHonours>>>([])
const weeks = ref<Awaited<ReturnType<typeof fetchWeeks>>>([])
const squad = ref<MySquad | null>(null)
const quiz = ref<QuizState | null>(null)

const leagueId = computed(() => leagues.active?.id ?? null)
const inSeason = computed(() => leagues.activeStatus === 'season')
const myTeam = computed(() =>
  leagues.current?.id === leagueId.value ? leagues.current?.teams.find((t) => t.manager_id === auth.session?.user.id) : undefined,
)
const nextWeek = computed(() => weeks.value.find((w) => !w.played_at) ?? null)
const nextMatch = computed(() => nextWeek.value?.matches.find((m) => m.home_team_id === myTeam.value?.id || m.away_team_id === myTeam.value?.id))
const opponent = computed(() => {
  const m = nextMatch.value
  if (!m || !myTeam.value) return null
  const home = m.home_team_id === myTeam.value.id
  const id = home ? m.away_team_id : m.home_team_id
  return { name: leagues.current?.teams.find((t) => t.id === id)?.name ?? 'Équipe inconnue', home }
})
// Le groupe n'existe qu'après le tirage du lundi ; on ne parle de composition que pour la semaine à jouer.
const squadForNext = computed(() => (squad.value && squad.value.week.id === nextWeek.value?.id ? squad.value : null))

async function refresh() {
  const id = leagueId.value
  if (!id) return
  try {
    await leagues.load(id)
  } catch {
    return
  }
  if (leagues.current?.status !== 'season') return
  const [w, s, q] = await Promise.all([
    fetchWeeks(id).catch(() => []),
    fetchMySquad(id).catch(() => null),
    fetchQuiz(id).catch(() => null),
  ])
  weeks.value = w
  squad.value = s
  quiz.value = q
}

// Sur mobile, on revient souvent sur l'app : on recharge à ce moment-là.
function onVisible() {
  if (document.visibilityState === 'visible') refresh()
}

onMounted(async () => {
  document.addEventListener('visibilitychange', onVisible)
  honours.value = await fetchHonours().catch(() => [])
})
onUnmounted(() => document.removeEventListener('visibilitychange', onVisible))
watch(leagueId, refresh, { immediate: true })
</script>

<template>
  <div class="flex flex-1 flex-col gap-6">
    <h1 class="text-4xl">
      Salut <span class="text-reward">{{ auth.profile?.username ?? '…' }}</span>
    </h1>

    <RouterLink
      v-if="leagues.active"
      :to="{ name: 'league', params: { id: leagues.active.id } }"
      class="block space-y-1 rounded-xl border border-action bg-surface p-4"
    >
      <span class="block text-sm text-muted">Ligue active</span>
      <span class="block truncate font-display text-2xl font-black uppercase">{{ leagues.active.name }}</span>
      <span class="block text-sm text-muted">{{ LEAGUE_STATUS_LABELS[leagues.active.status] }} · ouvrir ›</span>
    </RouterLink>

    <section v-else class="space-y-3">
      <p class="rounded-xl bg-surface p-4 text-muted">
        Le vestiaire est vide. Crée une ligue ou rejoins celle d'un pote.
      </p>
      <RouterLink :to="{ name: 'league-create' }" class="btn-primary block text-center">Créer une ligue</RouterLink>
      <RouterLink :to="{ name: 'league-join' }" class="btn-secondary block text-center">Rejoindre avec un code</RouterLink>
    </section>

    <section v-if="leagueId && inSeason" class="space-y-2">
      <h2 class="text-lg">À faire</h2>

      <RouterLink
        v-if="nextWeek"
        :to="{ name: 'schedule', params: { id: leagueId } }"
        class="block space-y-1 rounded-xl border border-line bg-surface p-4"
      >
        <span class="block text-sm text-muted">Prochain match · semaine {{ nextWeek.number }}</span>
        <span v-if="opponent" class="block truncate font-medium">
          {{ opponent.home ? 'Reçoit' : 'Se déplace chez' }} {{ opponent.name }}
        </span>
        <span class="block text-sm capitalize text-muted">{{ formatMatchDate(nextWeek.match_at) }}</span>
      </RouterLink>

      <RouterLink
        v-if="nextWeek"
        :to="{ name: squadForNext ? 'lineup' : 'squad', params: { id: leagueId } }"
        class="block space-y-1 rounded-xl border bg-surface p-4"
        :class="squadForNext && !squadForNext.lineup ? 'border-action' : 'border-line'"
      >
        <template v-if="!squadForNext">
          <span class="block font-medium">Groupe pas encore tiré</span>
          <span class="block text-sm text-muted">Le tirage a lieu le lundi.</span>
        </template>
        <template v-else-if="!squadForNext.lineup">
          <span class="block font-medium">Compose ton équipe</span>
          <span class="block text-sm text-muted">Sans composition, le onze sera tiré au hasard · composer ›</span>
        </template>
        <template v-else>
          <span class="block font-medium">Composition prête ✓</span>
          <span class="block text-sm text-muted">{{ squadForNext.lineup.formation }} · modifier jusqu'au match ›</span>
        </template>
      </RouterLink>

      <RouterLink
        v-if="quiz && quiz.status !== 'none'"
        :to="{ name: 'quiz', params: { id: leagueId } }"
        class="block space-y-1 rounded-xl border bg-surface p-4"
        :class="quiz.status === 'ready' ? 'border-action' : 'border-line'"
      >
        <span class="block font-medium">Quiz du jour</span>
        <span class="block text-sm text-muted">
          <template v-if="quiz.status === 'ready'">Une question t'attend · jouer ›</template>
          <template v-else-if="quiz.status === 'running'">Question en cours : réponds avant la fin du temps ›</template>
          <template v-else-if="quiz.status === 'answered'">
            {{ quiz.result?.correct ? 'Bonne réponse' : 'Raté' }} · bonus de la semaine {{ ((quiz.week_bonus ?? 0) * 100).toFixed(2).replace('.', ',') }} %
          </template>
          <template v-else>Trop tard pour aujourd'hui.</template>
        </span>
      </RouterLink>
    </section>

    <section v-if="honours.length" class="space-y-2">
      <h2 class="text-lg">Palmarès</h2>
      <ul class="space-y-2">
        <li v-for="honour in honours" :key="honour.id" class="flex items-center gap-3 rounded-xl border border-reward bg-surface p-3">
          <span class="text-2xl" aria-hidden="true">🏆</span>
          <span class="min-w-0">
            <span class="block truncate font-medium">Champion · {{ honour.leagues?.name }}</span>
            <span class="block text-sm text-muted">avec {{ honour.clubs?.name }}</span>
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>
