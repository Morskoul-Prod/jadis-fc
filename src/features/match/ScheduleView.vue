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
const logos = computed(() => new Map((leagues.current?.teams ?? []).map((t) => [t.id, leagues.logoOf(t)?.path ?? null])))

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
  <div class="flex flex-1 flex-col gap-5 lg:grid lg:grid-cols-2 lg:content-start lg:items-start lg:gap-x-6">
    <h1 class="text-3xl lg:col-span-2">Calendrier</h1>
    <p v-if="error" class="text-sm text-danger lg:col-span-2" role="alert">{{ error }}</p>
    <p v-if="loading" class="text-muted lg:col-span-2">Chargement…</p>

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
            <span class="flex min-w-0 flex-1 items-center justify-end gap-2">
              <span class="truncate">{{ names.get(match.home_team_id) }}</span>
              <img v-if="logos.get(match.home_team_id)" :src="logos.get(match.home_team_id)!" alt="" loading="lazy" class="size-7 shrink-0 object-contain" />
            </span>
            <span class="w-14 shrink-0 text-center font-display text-lg font-bold" :class="match.played_at ? 'text-reward' : 'text-muted'">
              {{ match.played_at ? `${match.home_goals} - ${match.away_goals}` : 'vs' }}
            </span>
            <span class="flex min-w-0 flex-1 items-center gap-2">
              <img v-if="logos.get(match.away_team_id)" :src="logos.get(match.away_team_id)!" alt="" loading="lazy" class="size-7 shrink-0 object-contain" />
              <span class="truncate">{{ names.get(match.away_team_id) }}</span>
            </span>
          </component>
        </li>
      </ul>
    </section>
  </div>
</template>
