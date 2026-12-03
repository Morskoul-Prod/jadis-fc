<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import PackOpening from '@/features/home/PackOpening.vue'
import ClubBadge from '@/features/league/ClubBadge.vue'
import { formatMatchDate, type MySquad } from '@/lib/squad'
import type { MatchRow } from '@/lib/match'
import { fetchMatch, fetchStandings, fetchWeeks } from '@/services/matches'
import { fetchHonours } from '@/services/progress'
import { fetchQuiz, type QuizState } from '@/services/quiz'
import { fetchMySquad, openPack } from '@/services/squad'
import { useAuthStore } from '@/stores/auth'
import { useLeagueStore } from '@/stores/league'

const auth = useAuthStore()
const router = useRouter()
const leagues = useLeagueStore()
const honours = ref<Awaited<ReturnType<typeof fetchHonours>>>([])
const weeks = ref<Awaited<ReturnType<typeof fetchWeeks>>>([])
const standings = ref<Awaited<ReturnType<typeof fetchStandings>>>([])
const squad = ref<MySquad | null>(null)
const quiz = ref<QuizState | null>(null)
const lastMatch = ref<MatchRow | null>(null)
const now = ref(Date.now())

const leagueId = computed(() => leagues.active?.id ?? null)
const inSeason = computed(() => leagues.activeStatus === 'season')
const teams = computed(() => (leagues.current?.id === leagueId.value ? leagues.current.teams : []))
const myTeam = computed(() => teams.value.find((t) => t.manager_id === auth.session?.user.id))
const teamById = computed(() => new Map(teams.value.map((t) => [t.id, t])))
const clubById = computed(() => new Map(leagues.clubs.map((c) => [c.id, c])))

type Fixture = { number: number; at: string; playedAt: string | null; mine: boolean; opponentId: string; homeGoals: number | null; awayGoals: number | null; id: string }
/** Mes matchs, dans l'ordre du calendrier. */
const fixtures = computed<Fixture[]>(() => {
  const me = myTeam.value?.id
  if (!me) return []
  return weeks.value.flatMap((w) => {
    const m = w.matches.find((x) => x.home_team_id === me || x.away_team_id === me)
    if (!m) return []
    const home = m.home_team_id === me
    return [{
      id: m.id, number: w.number, at: w.match_at, playedAt: m.played_at ?? w.played_at, mine: home,
      opponentId: home ? m.away_team_id : m.home_team_id,
      homeGoals: m.home_goals, awayGoals: m.away_goals,
    }]
  })
})
const upcoming = computed(() => fixtures.value.find((f) => !f.playedAt) ?? null)
const played = computed(() => fixtures.value.filter((f) => f.playedAt))
const last = computed(() => played.value.at(-1) ?? null)
const nextWeek = computed(() => weeks.value.find((w) => !w.played_at) ?? null)

/** Résultat vu de mon côté : V, N ou D. */
function outcome(f: Fixture): 'V' | 'N' | 'D' {
  const mine = f.mine ? f.homeGoals : f.awayGoals
  const theirs = f.mine ? f.awayGoals : f.homeGoals
  return (mine ?? 0) > (theirs ?? 0) ? 'V' : mine === theirs ? 'N' : 'D'
}
const form = computed(() => played.value.slice(-6).map(outcome))
const streak = computed(() => {
  let n = 0
  for (const f of [...played.value].reverse()) {
    if (outcome(f) !== 'V') break
    n++
  }
  return n
})

// Après un match, le bloc du haut montre le score pendant 36 h ; ensuite, ou sans match joué, le prochain.
const showResult = computed(() => {
  if (!last.value?.playedAt) return false
  return !upcoming.value || now.value - new Date(last.value.playedAt).getTime() < 36 * 3600_000
})
const heroFixture = computed(() => (showResult.value ? last.value : upcoming.value))

function sideOf(teamId: string | undefined) {
  const team = teamId ? teamById.value.get(teamId) : undefined
  const club = team?.club_id ? clubById.value.get(team.club_id) : undefined
  return { name: team?.name ?? '—', club, logo: team ? leagues.logoOf(team) : null, rank: standings.value.find((r) => r.team_id === teamId)?.rank }
}
const me = computed(() => sideOf(myTeam.value?.id))
const rival = computed(() => sideOf(heroFixture.value?.opponentId))
const myScore = computed(() => (heroFixture.value?.mine ? heroFixture.value.homeGoals : heroFixture.value?.awayGoals))
const rivalScore = computed(() => (heroFixture.value?.mine ? heroFixture.value.awayGoals : heroFixture.value?.homeGoals))

const countdown = computed(() => {
  if (!upcoming.value) return null
  const s = Math.max(0, Math.floor((new Date(upcoming.value.at).getTime() - now.value) / 1000))
  const pad = (n: number) => String(n).padStart(2, '0')
  return [
    { label: 'jours', value: String(Math.floor(s / 86400)) },
    { label: 'heures', value: pad(Math.floor((s % 86400) / 3600)) },
    { label: 'min', value: pad(Math.floor((s % 3600) / 60)) },
    { label: 'sec', value: pad(s % 60) },
  ]
})

// Le groupe n'existe qu'après le tirage du lundi ; on ne parle de composition que pour la semaine à jouer.
const squadForNext = computed(() => (squad.value && squad.value.week.id === nextWeek.value?.id ? squad.value : null))
// Protégés : au plus un par ligne (4), à choisir avant le tirage du lundi ; sans choix, tout le groupe est renouvelé.
const protectedCount = computed(() => squadForNext.value?.protections.length ?? 0)
const lineupMissing = computed(() => !!squadForNext.value && !squadForNext.value.lineup)

// Pochette du tirage : s'ouvre d'elle-même sur l'accueil tant qu'elle est scellée.
// « Plus tard » la referme pour cette visite ; un bandeau permet de la rouvrir.
const packPending = computed(() => !!squadForNext.value?.cards.length && !squadForNext.value.pack_opened_at)
const packSquad = ref<MySquad | null>(null)
const packPostponed = ref<string | null>(null)
watch(
  packPending,
  (pending) => {
    if (pending && packPostponed.value !== squadForNext.value!.week.id) showPack()
  },
  { immediate: true },
)
function showPack() {
  packSquad.value = squadForNext.value
}
function onPackOpen() {
  const pack = packSquad.value
  if (!pack || !leagueId.value) return
  openPack(leagueId.value, pack.week.id)
    .then(() => {
      if (squad.value?.week.id === pack.week.id) squad.value = { ...squad.value, pack_opened_at: new Date().toISOString() }
    })
    .catch(() => {})
}
function onPackLater() {
  packPostponed.value = packSquad.value?.week.id ?? null
  packSquad.value = null
}
function onPackSquad() {
  packSquad.value = null
  router.push({ name: 'squad', params: { id: leagueId.value! } })
}

const heroAction = computed(() => {
  const id = leagueId.value!
  if (showResult.value && heroFixture.value) return { label: 'Revoir le match ›', to: { name: 'match', params: { id, matchId: heroFixture.value.id } } }
  if (!squadForNext.value) return { label: 'Voir le calendrier ›', to: { name: 'schedule', params: { id } } }
  return { label: lineupMissing.value ? 'Composer mon onze ›' : 'Modifier ma composition ›', to: { name: 'lineup', params: { id } } }
})

type Step = { icon: string; label: string; state: 'done' | 'todo' | 'idle'; text: string; to: { name: string; params: { id: string } } }
const steps = computed<Step[]>(() => {
  const id = leagueId.value!
  const q = quiz.value
  const bonus = ((q?.week_bonus ?? 0) * 100).toFixed(1).replace('.', ',')
  return [
    squadForNext.value
      ? { icon: '🎴', label: 'Groupe', state: 'done', text: 'Tiré ✓', to: { name: 'squad', params: { id } } }
      : { icon: '🎴', label: 'Groupe', state: 'idle', text: 'Tirage lundi', to: { name: 'squad', params: { id } } },
    !squadForNext.value
      ? { icon: '📋', label: 'Onze', state: 'idle', text: 'Après le tirage', to: { name: 'lineup', params: { id } } }
      : { icon: '📋', label: 'Onze', state: lineupMissing.value ? 'todo' : 'done', text: lineupMissing.value ? 'À faire' : `${squadForNext.value.lineup!.formation} ✓`, to: { name: 'lineup', params: { id } } },
    q?.status === 'ready' || q?.status === 'running'
      ? { icon: '❓', label: 'Quiz', state: 'todo', text: q.status === 'ready' ? 'Dispo' : 'En cours', to: { name: 'quiz', params: { id } } }
      : q?.status === 'answered'
        ? { icon: '❓', label: 'Quiz', state: 'done', text: `${q.result?.correct ? 'Bonne réponse' : 'Raté'} · ${bonus} %`, to: { name: 'quiz', params: { id } } }
        : { icon: '❓', label: 'Quiz', state: 'idle', text: 'Demain', to: { name: 'quiz', params: { id } } },
  ]
})

/** Trois lignes du classement autour de la mienne. */
const miniTable = computed(() => {
  const rows = standings.value
  const i = rows.findIndex((r) => r.team_id === myTeam.value?.id)
  if (i < 0) return rows.slice(0, 3)
  const start = Math.min(Math.max(i - 1, 0), Math.max(rows.length - 3, 0))
  return rows.slice(start, start + 3)
})

async function refresh() {
  const id = leagueId.value
  if (!id) return
  try {
    await leagues.load(id)
  } catch {
    return
  }
  if (leagues.current?.status === 'lobby') return
  const [w, table, s, q] = await Promise.all([
    fetchWeeks(id).catch(() => []),
    fetchStandings(id).catch(() => []),
    fetchMySquad(id).catch(() => null),
    leagues.current?.status === 'season' ? fetchQuiz(id).catch(() => null) : Promise.resolve(null),
  ])
  weeks.value = w
  standings.value = table
  squad.value = s
  quiz.value = q
  // Phrase du résumé du dernier match : seulement si le bloc du haut montre le score.
  lastMatch.value = showResult.value && last.value ? await fetchMatch(last.value.id).catch(() => null) : null
}

// Sur mobile, on revient souvent sur l'app : on recharge à ce moment-là.
function onVisible() {
  if (document.visibilityState === 'visible') refresh()
}

let timer: ReturnType<typeof setInterval>
onMounted(async () => {
  document.addEventListener('visibilitychange', onVisible)
  timer = setInterval(() => (now.value = Date.now()), 1000)
  honours.value = await fetchHonours().catch(() => [])
})
onUnmounted(() => {
  document.removeEventListener('visibilitychange', onVisible)
  clearInterval(timer)
})
watch(leagueId, refresh, { immediate: true })
</script>

<template>
  <div class="flex flex-1 flex-col gap-4 lg:grid lg:grid-cols-[1.2fr_1fr] lg:content-start lg:items-start">
    <Teleport to="body">
      <PackOpening
        v-if="packSquad"
        :cards="packSquad.cards"
        :week-id="packSquad.week.id"
        :week-number="packSquad.week.number"
        :logo="me.logo"
        :club="me.club ?? null"
        @open="onPackOpen"
        @later="onPackLater"
        @close="packSquad = null"
        @squad="onPackSquad"
      />
    </Teleport>

    <p class="flex flex-wrap items-center gap-2 text-sm text-muted lg:col-span-2">
      <span>Salut <b class="text-reward">{{ auth.profile?.username ?? '…' }}</b></span>
      <span v-if="streak >= 2" class="rounded-full border border-reward px-2 py-0.5 text-xs text-reward">🔥 {{ streak }} victoires de suite</span>
    </p>

    <!-- Sans ligue -->
    <section v-if="!leagues.active" class="space-y-4 lg:col-span-2 lg:mx-auto lg:w-full lg:max-w-2xl lg:py-6">
      <div class="space-y-2 pt-4 text-center">
        <div class="text-6xl" aria-hidden="true">⚽️</div>
        <h1 class="text-3xl lg:text-5xl">Le vestiaire est vide</h1>
        <p class="text-muted">Monte ta ligue entre potes : chacun choisit un club et ne joue qu'avec ses anciens joueurs.</p>
      </div>
      <div class="space-y-4 lg:flex lg:justify-center lg:gap-3 lg:space-y-0 lg:[&>a]:w-60">
        <RouterLink :to="{ name: 'league-create' }" class="btn-primary block text-center">Créer une ligue</RouterLink>
        <RouterLink :to="{ name: 'league-join' }" class="btn-secondary block text-center">Rejoindre avec un code</RouterLink>
      </div>
      <div class="rounded-xl border border-line bg-surface p-3 text-sm text-muted">
        ① Choisis ton club · ② Reçois 16 joueurs le lundi · ③ Compose, match le samedi à 21 h
      </div>
    </section>

    <!-- Ligue en inscription ou terminée -->
    <RouterLink
      v-else-if="!inSeason && !fixtures.length"
      :to="{ name: 'league', params: { id: leagues.active.id } }"
      class="block space-y-1 rounded-xl border border-action bg-surface p-4 lg:col-span-2"
    >
      <span class="block text-sm text-muted">Ligue active</span>
      <span class="block truncate font-display text-2xl font-black uppercase">{{ leagues.active.name }}</span>
      <span class="block text-sm text-muted">{{ leagues.activeStatus === 'lobby' ? 'Inscriptions ouvertes : choisis ton club et invite tes potes ›' : 'Ouvrir ›' }}</span>
    </RouterLink>

    <!-- Saison : le match -->
    <template v-else-if="heroFixture">
      <section class="hero relative overflow-hidden rounded-2xl border border-line p-4 lg:col-span-2 lg:px-8 lg:py-5">
        <div class="relative space-y-3 lg:grid lg:grid-cols-[1fr_1.3fr_1fr] lg:items-center lg:gap-x-6 lg:gap-y-2 lg:space-y-0">
          <div class="flex justify-between text-xs lg:col-span-3 font-semibold uppercase tracking-wider text-muted">
            <span>{{ showResult ? 'Match joué' : 'Prochain match' }}</span>
            <span>Journée {{ heroFixture.number }} / {{ weeks.length }}</span>
          </div>

          <div class="flex items-center justify-around lg:contents">
            <div class="w-24 text-center lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:w-auto">
              <ClubBadge v-if="me.club" :club="me.club" :logo="me.logo" size="lg" class="mx-auto" />
              <div class="mt-1 truncate text-sm font-bold">{{ me.name }}</div>
              <div v-if="me.rank" class="text-xs text-muted">{{ me.rank }}ᵉ</div>
            </div>
            <div v-if="showResult" class="flex items-center gap-2 font-display text-5xl font-black text-reward lg:col-start-2 lg:row-start-2 lg:justify-center lg:text-7xl">
              {{ myScore }}<span class="text-3xl">–</span>{{ rivalScore }}
            </div>
            <div v-else class="font-display text-4xl font-black text-reward lg:col-start-2 lg:row-start-2 lg:text-center lg:text-5xl">VS</div>
            <div class="w-24 text-center lg:col-start-3 lg:row-span-2 lg:row-start-2 lg:w-auto">
              <ClubBadge v-if="rival.club" :club="rival.club" :logo="rival.logo" size="lg" class="mx-auto" />
              <div class="mt-1 truncate text-sm font-bold">{{ rival.name }}</div>
              <div v-if="rival.rank" class="text-xs text-muted">{{ rival.rank }}ᵉ</div>
            </div>
          </div>

          <div class="space-y-3 lg:col-start-2 lg:row-start-3 lg:mx-auto lg:w-full">
          <template v-if="showResult">
            <p v-if="lastMatch?.commentary?.headline" class="text-center text-sm italic text-muted">« {{ lastMatch.commentary.headline }} »</p>
          </template>
          <template v-else-if="countdown">
            <div class="flex justify-center gap-2">
              <div v-for="unit in countdown" :key="unit.label" class="w-14 rounded-xl border border-line bg-night-deep/80 py-1 text-center">
                <b class="block font-display text-2xl leading-none tabular-nums">{{ unit.value }}</b>
                <span class="text-[9px] uppercase tracking-wider text-muted">{{ unit.label }}</span>
              </div>
            </div>
            <p class="text-center text-xs capitalize text-muted">{{ formatMatchDate(heroFixture.at) }} · {{ heroFixture.mine ? 'à domicile' : 'à l\'extérieur' }}</p>
          </template>

          <RouterLink :to="heroAction.to" class="btn-primary block text-center lg:mx-auto lg:max-w-xs" :class="{ 'cta-pulse': lineupMissing && !showResult }">{{ heroAction.label }}</RouterLink>
          <p v-if="lineupMissing && !showResult" class="text-center text-xs text-reward">Sans composition, ton onze sera tiré au hasard</p>
          </div>
        </div>
      </section>

      <!-- Après un match, le suivant reste visible -->
      <RouterLink v-if="showResult && upcoming" :to="{ name: 'schedule', params: { id: leagueId! } }" class="block rounded-xl border border-line bg-surface p-3 text-sm lg:col-span-2">
        <span class="text-muted">Ensuite · journée {{ upcoming.number }} :</span>
        <span class="font-medium"> {{ sideOf(upcoming.opponentId).name }}</span>
        <span class="block capitalize text-muted">{{ formatMatchDate(upcoming.at) }}</span>
      </RouterLink>

      <!-- Pochette pas encore ouverte -->
      <button
        v-if="packPending && !packSquad"
        class="flex w-full items-center gap-3 rounded-xl border border-reward bg-reward/10 p-3 text-left lg:col-span-2"
        @click="showPack"
      >
        <span class="text-2xl" aria-hidden="true">🎴</span>
        <span class="flex-1">
          <b class="block">Ta pochette de la semaine t'attend</b>
          <span class="text-sm text-muted">Découvre les 16 joueurs de ton groupe</span>
        </span>
        <span class="font-bold text-reward">Ouvrir ›</span>
      </button>

      <!-- Protégés à choisir avant le tirage -->
      <RouterLink
        v-if="inSeason && squadForNext"
        :to="{ name: 'squad', params: { id: leagueId! } }"
        class="flex items-center gap-3 rounded-xl border bg-surface p-3 text-sm lg:col-span-2"
        :class="protectedCount ? 'border-line' : 'border-reward'"
      >
        <span class="text-2xl" aria-hidden="true">🛡️</span>
        <span class="flex-1">
          <b class="block">{{ protectedCount }} / 4 joueur{{ protectedCount > 1 ? 's' : '' }} gardé{{ protectedCount > 1 ? 's' : '' }}</b>
          <span class="text-muted">À choisir avant le tirage de lundi, sinon tout ton groupe est renouvelé.</span>
        </span>
        <span class="font-bold text-action">Choisir ›</span>
      </RouterLink>

      <!-- Étapes de la semaine -->
      <section v-if="inSeason" class="grid grid-cols-3 gap-2 lg:col-span-2 lg:gap-3">
        <RouterLink
          v-for="step in steps"
          :key="step.label"
          :to="step.to"
          class="rounded-xl border bg-surface px-1 py-2 text-center text-xs lg:grid lg:grid-cols-[auto_1fr] lg:items-center lg:gap-x-3 lg:px-4 lg:py-3 lg:text-left lg:text-sm"
          :class="step.state === 'done' ? 'border-action' : step.state === 'todo' ? 'border-reward bg-reward/10' : 'border-line'"
        >
          <span class="block text-xl lg:row-span-2 lg:text-3xl" aria-hidden="true">{{ step.icon }}</span>
          <b class="block text-sm lg:text-base">{{ step.label }}</b>
          <span class="font-semibold" :class="step.state === 'done' ? 'text-action' : step.state === 'todo' ? 'text-reward' : 'text-muted'">{{ step.text }}</span>
        </RouterLink>
      </section>

      <!-- Mini-classement et forme -->
      <section v-if="miniTable.length" class="space-y-1 rounded-xl border border-line bg-surface p-3 lg:p-4" :class="honours.length ? '' : 'lg:col-span-2'">
        <div class="flex items-baseline justify-between">
          <h2 class="text-lg">Classement</h2>
          <RouterLink :to="{ name: 'league', params: { id: leagueId! } }" class="text-xs text-action">Tout voir ›</RouterLink>
        </div>
        <div
          v-for="row in miniTable"
          :key="row.team_id"
          class="flex items-center gap-2 rounded-lg px-2 py-1 text-sm"
          :class="row.team_id === myTeam?.id ? 'bg-action/15 font-bold text-action' : ''"
        >
          <span class="w-4 text-muted">{{ row.rank }}</span>
          <span class="flex-1 truncate">{{ row.name }}</span>
          <span class="font-bold">{{ row.points }}</span>
        </div>
        <div v-if="form.length" class="flex items-center gap-1 pt-2">
          <span class="mr-1 text-xs text-muted">Ma forme</span>
          <span
            v-for="(r, i) in form"
            :key="i"
            class="grid size-5 place-items-center rounded text-[10px] font-bold text-action-ink"
            :class="r === 'V' ? 'bg-action' : r === 'N' ? 'bg-muted' : 'bg-line text-ink'"
          >{{ r }}</span>
        </div>
      </section>
    </template>

    <!-- Saison lancée, calendrier pas encore chargé -->
    <RouterLink
      v-else
      :to="{ name: 'league', params: { id: leagues.active.id } }"
      class="block space-y-1 rounded-xl border border-action bg-surface p-4 lg:col-span-2"
    >
      <span class="block text-sm text-muted">Ligue active</span>
      <span class="block truncate font-display text-2xl font-black uppercase">{{ leagues.active.name }}</span>
      <span class="block text-sm text-muted">Ouvrir ›</span>
    </RouterLink>

    <!-- Palmarès -->
    <section v-if="honours.length || !leagues.active" class="space-y-2" :class="leagues.active ? '' : 'lg:col-span-2 lg:mx-auto lg:w-full lg:max-w-md'">
      <h2 class="text-lg">Palmarès</h2>
      <ul class="grid grid-cols-3 gap-2">
        <li v-for="honour in honours" :key="honour.id" class="rounded-xl bg-reward px-1 py-2 text-center text-xs font-bold text-night">
          <span class="block text-2xl" aria-hidden="true">🏆</span>
          <span class="block truncate">{{ honour.leagues?.name }}</span>
          <span class="block truncate font-medium">{{ honour.clubs?.name }}</span>
        </li>
        <li v-for="n in Math.max(0, 3 - honours.length)" :key="`empty-${n}`" class="rounded-xl border border-dashed border-line px-1 py-2 text-center text-xs text-muted">
          <span class="block text-2xl opacity-40" aria-hidden="true">🏆</span>
          À gagner
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.hero {
  background:
    radial-gradient(120% 90% at 50% 0%, rgb(53 208 186 / 0.22), transparent 60%),
    linear-gradient(180deg, rgb(16 35 63 / 0.55), rgb(16 35 63 / 0.92)),
    repeating-linear-gradient(90deg, #1d6b40 0 28px, #1a613a 28px 56px);
}
.cta-pulse {
  box-shadow: 0 0 0 0 rgb(53 208 186 / 0.6);
  animation: cta-pulse 2s infinite;
}
@keyframes cta-pulse {
  70% { box-shadow: 0 0 0 10px rgb(53 208 186 / 0); }
  100% { box-shadow: 0 0 0 0 rgb(53 208 186 / 0); }
}
@media (prefers-reduced-motion: reduce) {
  .cta-pulse { animation: none; }
}
</style>
