<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { formatMatchDate } from '@/lib/squad'
import { fetchWeeks } from '@/services/matches'
import { useLeagueStore } from '@/stores/league'

const props = defineProps<{ id: string }>()
const leagues = useLeagueStore()
const weeks = ref<Awaited<ReturnType<typeof fetchWeeks>>>([])
const error = ref('')
const loading = ref(true)
const names = computed(() => new Map((leagues.current?.teams ?? []).map((t) => [t.id, t.name])))

onMounted(async () => {
  try {
    if (leagues.current?.id !== props.id) await leagues.load(props.id)
    weeks.value = await fetchWeeks(props.id)
  } catch {
    error.value = 'Impossible de charger le calendrier.'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="flex flex-1 flex-col gap-5">
    <RouterLink :to="{ name: 'league', params: { id } }" class="text-sm text-muted">← Ligue</RouterLink>
    <h1 class="text-3xl">Calendrier</h1>
    <p v-if="error" class="text-sm text-danger" role="alert">{{ error }}</p>
    <p v-if="loading" class="text-muted">Chargement…</p>

    <section v-for="week in weeks" :key="week.id" class="space-y-2">
      <h2 class="text-lg">
        Semaine {{ week.number }}
        <span class="text-sm font-normal text-muted normal-case">{{ formatMatchDate(week.match_at) }}</span>
      </h2>
      <ul class="divide-y divide-line rounded-xl border border-line bg-surface">
        <li v-for="match in week.matches" :key="match.id">
          <component
            :is="match.played_at ? 'RouterLink' : 'div'"
            v-bind="match.played_at ? { to: { name: 'match', params: { id, matchId: match.id } } } : {}"
            class="flex items-center gap-2 p-3 text-sm"
          >
            <span class="min-w-0 flex-1 truncate text-right">{{ names.get(match.home_team_id) }}</span>
            <span class="w-14 shrink-0 text-center font-display text-lg font-bold" :class="match.played_at ? 'text-reward' : 'text-muted'">
              {{ match.played_at ? `${match.home_goals} - ${match.away_goals}` : 'vs' }}
            </span>
            <span class="min-w-0 flex-1 truncate">{{ names.get(match.away_team_id) }}</span>
          </component>
        </li>
      </ul>
    </section>
  </div>
</template>
