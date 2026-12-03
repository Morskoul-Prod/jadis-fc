<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { leaderboards, ratingTone, type PlayerSeasonStats } from '@/lib/stats'
import { POSITION_LABELS } from '@/lib/squad'
import { fetchLeagueStats } from '@/services/matches'
import { useAuthStore } from '@/stores/auth'
import { useLeagueStore } from '@/stores/league'

const props = defineProps<{ id: string }>()
const auth = useAuthStore()
const leagues = useLeagueStore()
const stats = ref<PlayerSeasonStats[]>([])
const scope = ref<'league' | 'team'>('league')
const error = ref('')
const loading = ref(true)

const myTeam = computed(() => leagues.current?.teams.find((t) => t.manager_id === auth.session?.user.id))
const teamName = (id: string) => leagues.current?.teams.find((t) => t.id === id)?.name ?? '—'
const boards = computed(() => leaderboards(stats.value, scope.value === 'team' ? myTeam.value?.id : undefined))
const toneClass = { great: 'text-reward', good: 'text-action', average: 'text-ink', poor: 'text-danger' } as const
const format = (key: string, value: number) => (key === 'rating' ? value.toFixed(2).replace('.', ',') : String(value))

onMounted(async () => {
  try {
    if (leagues.current?.id !== props.id) await leagues.load(props.id)
    stats.value = await fetchLeagueStats(props.id)
  } catch {
    error.value = 'Impossible de charger les statistiques.'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="flex flex-1 flex-col gap-5">
    <h1 class="text-3xl">Statistiques</h1>

    <div v-if="myTeam" class="flex gap-1 rounded-xl bg-night-deep p-1 text-sm font-semibold" role="tablist" aria-label="Périmètre">
      <button
        v-for="option in [{ key: 'league', label: 'Toute la ligue' }, { key: 'team', label: 'Mon équipe' }] as const"
        :key="option.key"
        role="tab"
        :aria-selected="scope === option.key"
        class="flex-1 rounded-lg px-3 py-2"
        :class="scope === option.key ? 'bg-surface text-action' : 'text-muted'"
        @click="scope = option.key"
      >
        {{ option.label }}
      </button>
    </div>

    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <p v-if="loading" class="text-muted">Chargement…</p>
    <p v-else-if="!boards.length && !error" class="text-muted">Aucun match joué pour l'instant : les classements apparaîtront après le premier match.</p>

    <div class="space-y-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
      <section v-for="board in boards" :key="board.key" class="rounded-xl border border-line bg-surface p-4">
        <h2 class="text-lg">{{ board.title }}</h2>
        <ol class="mt-2 divide-y divide-line text-sm">
          <li v-for="(row, i) in board.rows" :key="row.stats.player_id + row.stats.team_id" class="flex items-center gap-3 py-2">
            <span class="w-5 text-center font-bold" :class="i === 0 ? 'text-reward' : 'text-muted'">{{ i + 1 }}</span>
            <span class="min-w-0 flex-1">
              <span class="block truncate font-medium">{{ row.stats.player_name }}</span>
              <span class="block truncate text-xs text-muted">
                {{ POSITION_LABELS[row.stats.slot] }} · {{ teamName(row.stats.team_id) }}<template v-if="row.detail"> · {{ row.detail }}</template>
              </span>
            </span>
            <span class="text-right">
              <span class="block text-lg font-black" :class="board.key === 'rating' ? toneClass[ratingTone(row.value)] : 'text-reward'">{{ format(board.key, row.value) }}</span>
              <span v-if="i === 0" class="block max-w-28 text-[10px] leading-tight text-muted">{{ board.unit }}</span>
            </span>
          </li>
        </ol>
      </section>
    </div>
  </div>
</template>
