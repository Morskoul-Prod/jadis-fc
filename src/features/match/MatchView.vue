<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { MatchStats } from '@/lib/match'
import { POSITION_LABELS } from '@/lib/squad'
import { buildReplay, type PitchRating } from '@/lib/replay'
import { fetchMatch, fetchMatchLineups, fetchMatchPlayerStats } from '@/services/matches'
import { ratingTone } from '@/lib/stats'
import { useLeagueStore } from '@/stores/league'
import PitchReplay from './PitchReplay.vue'
import { FORMATIONS, STYLE_LABELS, type FormationId, type Style } from '@game/lineup/formations.ts'

const props = defineProps<{ id: string; matchId: string }>()
const leagues = useLeagueStore()
const match = ref<Awaited<ReturnType<typeof fetchMatch>>>(null)
const lineups = ref<Awaited<ReturnType<typeof fetchMatchLineups>> | null>(null)
const ratings = ref<Awaited<ReturnType<typeof fetchMatchPlayerStats>>>([])
const error = ref('')
const loading = ref(true)

const teamName = (id: string) => leagues.current?.teams.find((t) => t.id === id)?.name ?? '—'
const teamLogo = (id: string) => {
  const team = leagues.current?.teams.find((t) => t.id === id)
  return team ? leagues.logoOf(team) : null
}
const commentary = computed(() => match.value?.commentary ?? null)
const stats = computed(() => match.value?.stats ?? null)
const events = computed(() => match.value?.events ?? [])
const goals = computed(() => events.value.filter((e) => e.kind === 'goal'))
const ratingsOf = (teamId: string) => ratings.value.filter((r) => r.team_id === teamId)
const toneClass = { great: 'bg-reward text-night-deep', good: 'bg-action text-action-ink', average: 'bg-night-deep text-ink', poor: 'bg-danger text-night-deep' } as const
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`
/** Ce qui a fait la note, en quelques mots. */
function highlights(r: (typeof ratings.value)[number]) {
  const parts: string[] = []
  if (r.goals) parts.push(plural(r.goals, 'but'))
  if (r.assists) parts.push(plural(r.assists, 'passe décisive'))
  if (r.saves) parts.push(plural(r.saves, 'arrêt'))
  if (r.clean_sheet) parts.push('sans but encaissé')
  const duels = r.tackles + r.interceptions + r.blocks + r.clearances
  if (duels) parts.push(plural(duels, 'geste défensif'))
  if (r.key_passes) parts.push(plural(r.key_passes, 'passe clé'))
  if (r.goals_conceded && r.slot === 'GB') parts.push(`${r.goals_conceded} encaissé${r.goals_conceded > 1 ? 's' : ''}`)
  return parts.join(' · ')
}
const pitchRatings = computed(
  () =>
    new Map<string, PitchRating>(
      ratings.value.filter((r) => r.rating != null).map((r) => [r.player_id, { rating: Number(r.rating), manOfTheMatch: !!r.man_of_the_match }]),
    ),
)
const players = computed(() => new Map((lineups.value?.players ?? []).map((p) => [p.id, p])))
const replay = computed(() => {
  const m = match.value
  if (!m?.played_at || !lineups.value || !m.stats) return null
  const side = (teamId: string) => {
    const l = lineups.value!.lineups.find((x) => x.team_id === teamId)
    return l ? { formationSlots: FORMATIONS[l.formation as FormationId] ?? [], starters: l.starters } : { formationSlots: [], starters: [] }
  }
  return buildReplay({
    matchId: m.id,
    home: side(m.home_team_id),
    away: side(m.away_team_id),
    players: players.value,
    events: m.events ?? [],
    commentary: m.commentary?.lines ?? [],
    possessionHome: m.stats.possession.home,
  })
})

onMounted(async () => {
  try {
    if (leagues.current?.id !== props.id) await leagues.load(props.id)
    match.value = await fetchMatch(props.matchId)
    if (match.value?.played_at) {
      ;[lineups.value, ratings.value] = await Promise.all([
        fetchMatchLineups(match.value.week_id, [match.value.home_team_id, match.value.away_team_id]),
        fetchMatchPlayerStats(match.value.id).catch(() => []),
      ])
    }
  } catch {
    error.value = 'Impossible de charger le match.'
  } finally {
    loading.value = false
  }
})

const bars: { label: string; key: keyof MatchStats }[] = [
  { label: 'Possession', key: 'possession' },
  { label: 'Tirs', key: 'shots' },
  { label: 'Tirs cadrés', key: 'onTarget' },
]
</script>

<template>
  <div class="flex flex-1 flex-col gap-5 lg:grid lg:grid-cols-[1fr_22rem] lg:content-start lg:items-start lg:gap-x-6">
    <div class="space-y-5 lg:col-span-2 lg:row-start-1">
      <RouterLink :to="{ name: 'schedule', params: { id } }" class="block text-sm text-muted">← Calendrier</RouterLink>
      <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
      <p v-if="loading" class="text-muted">Chargement…</p>
      <p v-else-if="!match" class="text-muted">Match introuvable.</p>
    </div>

    <template v-if="match">
      <header class="text-center lg:col-span-2 lg:row-start-2">
        <p class="text-sm text-muted">Semaine {{ match.weeks?.number }}</p>
        <div class="mt-2 flex items-center justify-center gap-3">
          <span class="flex min-w-0 flex-1 items-center justify-end gap-2 font-medium">
            <span class="truncate">{{ teamName(match.home_team_id) }}</span>
            <img v-if="teamLogo(match.home_team_id)" :src="teamLogo(match.home_team_id)!.path" alt="" class="size-8 shrink-0 object-contain" />
          </span>
          <span class="font-display text-5xl font-black text-reward">
            {{ match.played_at ? `${match.home_goals} - ${match.away_goals}` : 'vs' }}
          </span>
          <span class="flex min-w-0 flex-1 items-center gap-2 font-medium">
            <img v-if="teamLogo(match.away_team_id)" :src="teamLogo(match.away_team_id)!.path" alt="" class="size-8 shrink-0 object-contain" />
            <span class="truncate">{{ teamName(match.away_team_id) }}</span>
          </span>
        </div>
        <p v-if="commentary" class="mt-3 text-balance text-muted italic">{{ commentary.headline }}</p>
        <p v-if="!match.played_at" class="mt-3 text-muted">Pas encore joué. Les compositions seront dévoilées au coup d'envoi.</p>
      </header>

      <template v-if="match.played_at">
        <PitchReplay
          v-if="replay"
          class="lg:col-start-1 lg:row-start-3"
          :input="replay"
          :ratings="pitchRatings"
          :home-name="teamName(match.home_team_id)"
          :away-name="teamName(match.away_team_id)"
        />

        <section v-if="goals.length" class="space-y-1 lg:col-start-1 lg:row-start-4">
          <h2 class="text-lg">Buts</h2>
          <ul class="rounded-xl border border-line bg-surface p-3 text-sm">
            <li v-for="(goal, i) in goals" :key="i" class="flex gap-2 py-0.5" :class="goal.side === 'away' ? 'flex-row-reverse text-right' : ''">
              <span class="text-muted">{{ goal.minute }}'</span>
              <span>{{ goal.player.name }}<span v-if="goal.assist" class="text-muted"> (passe de {{ goal.assist.name }})</span></span>
            </li>
          </ul>
        </section>

        <section v-if="stats" class="space-y-2 lg:col-start-1 lg:row-start-5">
          <h2 class="text-lg">Statistiques</h2>
          <div v-for="bar in bars" :key="bar.key" class="text-sm">
            <div class="flex justify-between">
              <span>{{ stats[bar.key].home }}{{ bar.key === 'possession' ? ' %' : '' }}</span>
              <span class="text-muted">{{ bar.label }}</span>
              <span>{{ stats[bar.key].away }}{{ bar.key === 'possession' ? ' %' : '' }}</span>
            </div>
            <div class="mt-1 flex h-2 overflow-hidden rounded-full bg-night-deep">
              <div class="bg-action" :style="{ width: `${(stats[bar.key].home / Math.max(1, stats[bar.key].home + stats[bar.key].away)) * 100}%` }" />
              <div class="bg-reward" :style="{ width: `${(stats[bar.key].away / Math.max(1, stats[bar.key].home + stats[bar.key].away)) * 100}%` }" />
            </div>
          </div>
        </section>

        <section v-if="ratings.length" class="space-y-3 lg:col-start-1 lg:row-start-6 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
          <h2 class="text-lg lg:col-span-2">Notes des joueurs</h2>
          <div v-for="side in [match.home_team_id, match.away_team_id]" :key="side" class="rounded-xl border border-line bg-surface p-3">
            <p class="font-medium">{{ teamName(side) }}</p>
            <ul class="mt-2 divide-y divide-line text-sm">
              <li v-for="r in ratingsOf(side)" :key="r.player_id" class="flex items-center gap-3 py-1.5">
                <span class="w-10 shrink-0 rounded-md py-0.5 text-center font-bold" :class="toneClass[ratingTone(Number(r.rating))]">
                  {{ Number(r.rating).toFixed(1).replace('.', ',') }}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate">
                    {{ r.player_name }}
                    <span v-if="r.man_of_the_match" class="ml-1 text-reward" title="Homme du match">★ Homme du match</span>
                  </span>
                  <span class="block truncate text-xs text-muted">
                    {{ POSITION_LABELS[r.slot] }}<template v-if="!r.starter"> · remplaçant ({{ r.minutes }}')</template><template v-else-if="r.minutes < 90"> · sorti ({{ r.minutes }}')</template>
                    <template v-if="highlights(r)"> · {{ highlights(r) }}</template>
                  </span>
                </span>
              </li>
            </ul>
          </div>
        </section>

        <section v-if="commentary" class="space-y-2 lg:sticky lg:top-8 lg:col-start-2 lg:row-span-5 lg:row-start-3 lg:max-h-[calc(100dvh-4rem)] lg:overflow-y-auto lg:pr-1">
          <h2 class="text-lg">Le match raconté</h2>
          <ul class="space-y-2 text-sm">
            <li v-for="(line, i) in commentary.lines" :key="i" class="rounded-lg bg-surface p-3">
              <span v-if="line.minute" class="mr-2 font-bold text-reward">{{ line.minute }}'</span>{{ line.text }}
            </li>
          </ul>
        </section>

        <section v-if="lineups" class="space-y-3 lg:col-start-1 lg:row-start-7 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
          <h2 class="text-lg lg:col-span-2">Compositions</h2>
          <div v-for="side in [match.home_team_id, match.away_team_id]" :key="side" class="rounded-xl border border-line bg-surface p-3">
            <template v-for="lineup in lineups.lineups.filter((l) => l.team_id === side)" :key="lineup.team_id">
              <p class="font-medium">
                {{ teamName(side) }} · {{ lineup.formation }} · {{ STYLE_LABELS[lineup.style as Style] }}
              </p>
              <p v-if="lineup.is_random" class="text-xs text-danger">Composition tirée au hasard.</p>
              <ol class="mt-2 grid grid-cols-1 gap-0.5 text-sm">
                <li v-for="(pid, i) in lineup.starters" :key="pid" class="flex gap-2">
                  <span class="w-8 text-xs font-bold text-muted">{{ FORMATIONS[lineup.formation as FormationId][i] }}</span>
                  <span>{{ players.get(pid)?.name }}</span>
                  <span v-if="players.get(pid) && players.get(pid)!.position !== FORMATIONS[lineup.formation as FormationId][i]" class="text-xs text-muted">
                    ({{ POSITION_LABELS[players.get(pid)!.position] }})
                  </span>
                </li>
              </ol>
            </template>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>
